//! Histórico do clipboard em SQLite. Imagens ficam em arquivo; o banco guarda o nome.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use sha2::{Digest, Sha256};

/// Quantos itens não fixados o histórico guarda.
pub const MAX_UNPINNED: i64 = 300;
const PREVIEW_CHARS: usize = 500;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: i64,
    pub kind: String,
    pub preview: Option<String>,
    pub source: String,
    pub pinned: bool,
    pub created_at: i64,
    pub used_at: i64,
}

/// Conteúdo completo de um item, para pôr de volta no clipboard.
pub enum Content {
    Text(String),
    Image(PathBuf),
}

pub struct Db {
    conn: Connection,
    images_dir: PathBuf,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn hash(kind: &str, bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(kind.as_bytes());
    h.update([0]);
    h.update(bytes);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// Escapa `%`, `_` e `\` para usar o texto como literal num LIKE ... ESCAPE '\'.
fn like_pattern(query: &str) -> String {
    let mut out = String::with_capacity(query.len() + 2);
    out.push('%');
    for c in query.chars() {
        if matches!(c, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('%');
    out
}

impl Db {
    /// Abre (ou cria) o banco em `dir/history.db` e as imagens em `dir/images`.
    pub fn open(dir: &Path) -> rusqlite::Result<Self> {
        let images_dir = dir.join("images");
        fs::create_dir_all(&images_dir)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
        Self::init(Connection::open(dir.join("history.db"))?, images_dir)
    }

    #[cfg(test)]
    fn open_in_memory(images_dir: PathBuf) -> rusqlite::Result<Self> {
        fs::create_dir_all(&images_dir).unwrap();
        Self::init(Connection::open_in_memory()?, images_dir)
    }

    fn init(conn: Connection, images_dir: PathBuf) -> rusqlite::Result<Self> {
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS items (
               id INTEGER PRIMARY KEY,
               kind TEXT NOT NULL CHECK (kind IN ('text', 'image')),
               text TEXT,
               image_file TEXT,
               hash TEXT NOT NULL UNIQUE,
               source TEXT NOT NULL DEFAULT '',
               pinned INTEGER NOT NULL DEFAULT 0,
               created_at INTEGER NOT NULL,
               used_at INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS items_order ON items (pinned DESC, used_at DESC);",
        )?;
        Ok(Self { conn, images_dir })
    }

    pub fn add_text(&mut self, text: &str, source: &str) -> rusqlite::Result<i64> {
        let h = hash("text", text.as_bytes());
        self.upsert("text", Some(text), None, &h, source)
    }

    /// Grava o PNG em arquivo (nome = hash) e o item no banco.
    pub fn add_image(&mut self, png: &[u8], source: &str) -> rusqlite::Result<i64> {
        let h = hash("image", png);
        let file = format!("{h}.png");
        let path = self.images_dir.join(&file);
        if !path.exists() {
            fs::write(&path, png)
                .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
        }
        self.upsert("image", None, Some(&file), &h, source)
    }

    fn upsert(
        &mut self,
        kind: &str,
        text: Option<&str>,
        image_file: Option<&str>,
        h: &str,
        source: &str,
    ) -> rusqlite::Result<i64> {
        let now = now_ms();
        let tx = self.conn.transaction()?;
        let id: i64 = tx.query_row(
            "INSERT INTO items (kind, text, image_file, hash, source, created_at, used_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
             ON CONFLICT (hash) DO UPDATE SET used_at = excluded.used_at
             RETURNING id",
            params![kind, text, image_file, h, source, now],
            |r| r.get(0),
        )?;
        let pruned = prune(&tx)?;
        tx.commit()?;
        self.remove_files(&pruned);
        Ok(id)
    }

    pub fn list(&self, query: &str) -> rusqlite::Result<Vec<Item>> {
        let query = query.trim();
        let mut stmt = self.conn.prepare(
            "SELECT id, kind, substr(text, 1, ?2), source, pinned, created_at, used_at
             FROM items
             WHERE ?1 = '' OR (kind = 'text' AND text LIKE ?3 ESCAPE '\\')
             ORDER BY pinned DESC, used_at DESC, id DESC",
        )?;
        let rows = stmt.query_map(
            params![query, PREVIEW_CHARS as i64, like_pattern(query)],
            |r| {
                Ok(Item {
                    id: r.get(0)?,
                    kind: r.get(1)?,
                    preview: r.get(2)?,
                    source: r.get(3)?,
                    pinned: r.get::<_, i64>(4)? != 0,
                    created_at: r.get(5)?,
                    used_at: r.get(6)?,
                })
            },
        )?;
        rows.collect()
    }

    pub fn content(&self, id: i64) -> rusqlite::Result<Option<Content>> {
        self.conn
            .query_row(
                "SELECT kind, text, image_file FROM items WHERE id = ?1",
                params![id],
                |r| {
                    let kind: String = r.get(0)?;
                    Ok(if kind == "image" {
                        Content::Image(self.images_dir.join(r.get::<_, String>(2)?))
                    } else {
                        Content::Text(r.get(1)?)
                    })
                },
            )
            .optional()
    }

    /// Marca o item como recém-usado, levando-o ao topo.
    pub fn touch(&self, id: i64) -> rusqlite::Result<()> {
        self.conn.execute(
            "UPDATE items SET used_at = ?2 WHERE id = ?1",
            params![id, now_ms()],
        )?;
        Ok(())
    }

    pub fn toggle_pin(&mut self, id: i64) -> rusqlite::Result<()> {
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE items SET pinned = 1 - pinned WHERE id = ?1",
            params![id],
        )?;
        // Desafixar pode passar do limite.
        let pruned = prune(&tx)?;
        tx.commit()?;
        self.remove_files(&pruned);
        Ok(())
    }

    pub fn delete(&mut self, id: i64) -> rusqlite::Result<()> {
        let files: Vec<String> = self
            .conn
            .query_row(
                "DELETE FROM items WHERE id = ?1 RETURNING image_file",
                params![id],
                |r| r.get::<_, Option<String>>(0),
            )
            .optional()?
            .flatten()
            .into_iter()
            .collect();
        self.remove_files(&files);
        Ok(())
    }

    /// Apaga tudo o que não está fixado.
    pub fn clear(&mut self) -> rusqlite::Result<()> {
        let files: Vec<String> = {
            let mut stmt = self.conn.prepare(
                "DELETE FROM items WHERE pinned = 0 RETURNING image_file",
            )?;
            stmt.query_map([], |r| r.get::<_, Option<String>>(0))?
                .filter_map(|f| f.transpose())
                .collect::<rusqlite::Result<_>>()?
        };
        self.remove_files(&files);
        Ok(())
    }

    /// Só apaga o arquivo se nenhum item ainda aponta para ele.
    fn remove_files(&self, files: &[String]) {
        for f in files {
            let still_used: bool = self
                .conn
                .query_row(
                    "SELECT EXISTS (SELECT 1 FROM items WHERE image_file = ?1)",
                    params![f],
                    |r| r.get(0),
                )
                .unwrap_or(true);
            if !still_used {
                let _ = fs::remove_file(self.images_dir.join(f));
            }
        }
    }
}

/// Remove os não fixados além de MAX_UNPINNED e devolve os arquivos de imagem deles.
fn prune(tx: &rusqlite::Transaction) -> rusqlite::Result<Vec<String>> {
    let mut stmt = tx.prepare(
        "DELETE FROM items WHERE id IN (
           SELECT id FROM items WHERE pinned = 0
           ORDER BY used_at DESC, id DESC
           LIMIT -1 OFFSET ?1
         ) RETURNING image_file",
    )?;
    stmt.query_map(params![MAX_UNPINNED], |r| r.get::<_, Option<String>>(0))?
        .filter_map(|f| f.transpose())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> (Db, PathBuf) {
        use std::sync::atomic::{AtomicU32, Ordering};
        static N: AtomicU32 = AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!(
            "jimmy-test-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        (Db::open_in_memory(dir.join("images")).unwrap(), dir)
    }

    #[test]
    fn same_text_is_not_duplicated_and_goes_to_top() {
        let (mut db, _) = db();
        let a = db.add_text("olá mundo", "gedit").unwrap();
        db.add_text("outro", "gedit").unwrap();
        std::thread::sleep(std::time::Duration::from_millis(2));
        let again = db.add_text("olá mundo", "kitty").unwrap();
        assert_eq!(a, again);
        let items = db.list("").unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].id, a);
    }

    #[test]
    fn same_image_is_one_item_and_one_file() {
        let (mut db, dir) = db();
        let a = db.add_image(b"png-bytes", "firefox").unwrap();
        let b = db.add_image(b"png-bytes", "firefox").unwrap();
        assert_eq!(a, b);
        assert_eq!(fs::read_dir(dir.join("images")).unwrap().count(), 1);
        assert!(matches!(db.content(a).unwrap(), Some(Content::Image(p)) if p.exists()));
    }

    #[test]
    fn prunes_oldest_unpinned_and_their_files_but_keeps_pinned() {
        let (mut db, dir) = db();
        let first_image = db.add_image(b"old", "").unwrap();
        let pinned = db.add_text("fixado", "").unwrap();
        db.toggle_pin(pinned).unwrap();
        for i in 0..MAX_UNPINNED {
            db.add_text(&format!("item {i}"), "").unwrap();
        }
        let items = db.list("").unwrap();
        assert_eq!(items.len() as i64, MAX_UNPINNED + 1);
        assert!(items[0].pinned && items[0].id == pinned);
        assert!(items.iter().all(|i| i.id != first_image));
        assert_eq!(fs::read_dir(dir.join("images")).unwrap().count(), 0);
    }

    #[test]
    fn exactly_max_unpinned_keeps_everything() {
        let (mut db, _) = db();
        for i in 0..MAX_UNPINNED {
            db.add_text(&format!("item {i}"), "").unwrap();
        }
        assert_eq!(db.list("").unwrap().len() as i64, MAX_UNPINNED);
    }

    #[test]
    fn search_treats_wildcards_as_literals() {
        let (mut db, _) = db();
        db.add_text("100% certo", "").unwrap();
        db.add_text("1000 certo", "").unwrap();
        db.add_text("snake_case", "").unwrap();
        db.add_text("snakeXcase", "").unwrap();
        let pct: Vec<_> = db.list("0%").unwrap().into_iter().map(|i| i.preview).collect();
        assert_eq!(pct, vec![Some("100% certo".into())]);
        assert_eq!(db.list("e_c").unwrap().len(), 1);
        assert_eq!(db.list("  ").unwrap().len(), 4);
        assert_eq!(db.list("'; DROP TABLE items; --").unwrap().len(), 0);
        assert_eq!(db.list("").unwrap().len(), 4);
    }

    #[test]
    fn preview_is_truncated_but_content_is_full() {
        let (mut db, _) = db();
        let long = "a".repeat(PREVIEW_CHARS + 10);
        let id = db.add_text(&long, "").unwrap();
        assert_eq!(db.list("").unwrap()[0].preview.as_ref().unwrap().len(), PREVIEW_CHARS);
        assert!(matches!(db.content(id).unwrap(), Some(Content::Text(t)) if t == long));
    }

    #[test]
    fn clear_keeps_pinned_and_delete_removes_file() {
        let (mut db, dir) = db();
        let img = db.add_image(b"x", "").unwrap();
        let keep = db.add_text("keep", "").unwrap();
        db.toggle_pin(keep).unwrap();
        db.add_text("go", "").unwrap();
        db.delete(img).unwrap();
        assert_eq!(fs::read_dir(dir.join("images")).unwrap().count(), 0);
        db.clear().unwrap();
        let items = db.list("").unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, keep);
        assert!(db.content(999).unwrap().is_none());
    }
}
