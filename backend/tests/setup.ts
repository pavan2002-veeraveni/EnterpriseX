process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'super_secret_jwt_key_that_is_at_least_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'super_secret_refresh_key_at_least_32_characters_long';
process.env.DATABASE_URL = 'postgresql://erp_user:erp_password@localhost:5432/enterprisex_test';
process.env.LOG_LEVEL = 'error';

jest.setTimeout(30000);
