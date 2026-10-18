CREATE TABLE IF NOT EXISTS "User" (
    id           BIGSERIAL PRIMARY KEY,
    username     VARCHAR(255) NOT NULL UNIQUE,
    email        VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    active       BOOLEAN NOT NULL DEFAULT true
);

COMMENT ON TABLE "User" IS 'Application users';
COMMENT ON COLUMN "User".username IS 'Login identifier';
COMMENT ON COLUMN "User".email IS 'Email address';
COMMENT ON COLUMN "User".password_hash IS 'Bcrypt hashed password';
COMMENT ON COLUMN "User".active IS 'Account status';
