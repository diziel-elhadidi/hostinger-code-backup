-- Fix missing national_id column in drivers table
-- Run this SQL on your database: u306458086_de

-- Check if column exists first
SET @col_exists = (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'u306458086_de'
    AND TABLE_NAME = 'drivers'
    AND COLUMN_NAME = 'national_id'
);

-- Add column if it doesn't exist
SET @sql = IF(@col_exists = 0,
    'ALTER TABLE drivers ADD COLUMN national_id VARCHAR(20) NULL',
    'SELECT "Column national_id already exists" AS message'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Add unique index if it doesn't exist
SET @index_exists = (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = 'u306458086_de'
    AND TABLE_NAME = 'drivers'
    AND INDEX_NAME = 'drivers_national_id_unique'
);

SET @sql = IF(@index_exists = 0,
    'ALTER TABLE drivers ADD UNIQUE INDEX drivers_national_id_unique (national_id)',
    'SELECT "Unique index already exists" AS message'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Add regular index if it doesn't exist
SET @index_exists2 = (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = 'u306458086_de'
    AND TABLE_NAME = 'drivers'
    AND INDEX_NAME = 'drivers_national_id_index'
);

SET @sql = IF(@index_exists2 = 0,
    'CREATE INDEX drivers_national_id_index ON drivers (national_id)',
    'SELECT "Index already exists" AS message'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

