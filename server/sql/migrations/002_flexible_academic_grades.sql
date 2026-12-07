SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'education_level') = 0,
  'ALTER TABLE grades ADD COLUMN education_level VARCHAR(32) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'grading_system_type') = 0,
  'ALTER TABLE grades ADD COLUMN grading_system_type VARCHAR(32) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'grade_direction') = 0,
  'ALTER TABLE grades ADD COLUMN grade_direction VARCHAR(24) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'grade_scale_min') = 0,
  'ALTER TABLE grades ADD COLUMN grade_scale_min DECIMAL(7,2) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'grade_scale_max') = 0,
  'ALTER TABLE grades ADD COLUMN grade_scale_max DECIMAL(7,2) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'original_average') = 0,
  'ALTER TABLE grades ADD COLUMN original_average DECIMAL(7,2) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'normalized_grade') = 0,
  'ALTER TABLE grades ADD COLUMN normalized_grade DECIMAL(7,2) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'grade_interpretation') = 0,
  'ALTER TABLE grades ADD COLUMN grade_interpretation VARCHAR(64) NULL',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE() AND table_name = 'grades' AND column_name = 'updated_at') = 0,
  'ALTER TABLE grades ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS grade_interpretation_rules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  education_level VARCHAR(32) NOT NULL,
  grading_system_type VARCHAR(32) NOT NULL,
  grade_direction VARCHAR(24) NOT NULL,
  min_grade DECIMAL(7,2) NOT NULL,
  max_grade DECIMAL(7,2) NOT NULL,
  interpretation VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_grade_interpretation_range
    (education_level, grading_system_type, grade_direction, min_grade, max_grade),
  INDEX idx_grade_interpretation_lookup
    (education_level, grading_system_type, grade_direction)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
