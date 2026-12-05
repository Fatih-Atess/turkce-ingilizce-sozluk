-- 001: initial schema.
-- NVARCHAR stores Unicode, so Turkish letters (ş ğ ı İ ö ü ç) are kept correctly.

CREATE TABLE entries (
    id             INT IDENTITY(1,1) PRIMARY KEY,             -- auto-numbered unique id
    lang           CHAR(2)       NOT NULL CHECK (lang IN ('tr', 'en')),
    headword       NVARCHAR(200) NOT NULL,                     -- as written: "Soğan"
    headword_norm  NVARCHAR(200) NOT NULL,                     -- search key: "sogan"
    part_of_speech NVARCHAR(30)  NULL,                         -- noun, verb, adj...
    created_at     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

-- An INDEX is like the alphabetical index of a book: prefix searches on
-- (lang, headword_norm) jump straight to the right rows instead of scanning all.
CREATE INDEX ix_entries_search ON entries (lang, headword_norm);

CREATE TABLE translations (
    id       INT IDENTITY(1,1) PRIMARY KEY,
    entry_id INT NOT NULL REFERENCES entries (id) ON DELETE CASCADE, -- FOREIGN KEY
    text     NVARCHAR(300) NOT NULL,
    example  NVARCHAR(500) NULL
);
CREATE INDEX ix_translations_entry ON translations (entry_id);

-- Users are identified by their Entra object id (oid claim in the token).
CREATE TABLE users (
    oid          UNIQUEIDENTIFIER PRIMARY KEY,
    display_name NVARCHAR(200) NULL,
    created_at   DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE favorites (
    user_oid   UNIQUEIDENTIFIER NOT NULL REFERENCES users (oid),
    entry_id   INT NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    PRIMARY KEY (user_oid, entry_id)       -- a word can be a favorite only once per user
);

-- One row per uploaded CSV file (Lesson 7).
CREATE TABLE imports (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    user_oid    UNIQUEIDENTIFIER NOT NULL REFERENCES users (oid),
    s3_key      NVARCHAR(400) NOT NULL,
    status      VARCHAR(20) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'processing', 'done', 'failed')),
    rows_ok     INT NULL,
    rows_failed INT NULL,
    report_key  NVARCHAR(400) NULL,
    created_at  DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
