-- Initialize EnterpriseX database
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Shadow database for Prisma migrations
CREATE DATABASE enterprisex_shadow;
GRANT ALL PRIVILEGES ON DATABASE enterprisex_shadow TO erp_user;
