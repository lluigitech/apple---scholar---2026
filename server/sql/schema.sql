CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('admin','scholar','officer') NOT NULL DEFAULT 'scholar',
  year_level VARCHAR(64) DEFAULT NULL,
  birth_date DATE DEFAULT NULL,
  age INT DEFAULT NULL,
  phone VARCHAR(64) DEFAULT NULL,
  address VARCHAR(255) DEFAULT NULL,
  course VARCHAR(255) DEFAULT NULL,
  track_strand VARCHAR(255) DEFAULT NULL,
  school VARCHAR(255) DEFAULT NULL,
  qr_code VARCHAR(255) DEFAULT NULL,
  status VARCHAR(32) DEFAULT 'active',
  archived_at DATETIME DEFAULT NULL,
  must_change_password TINYINT DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS auth_token_revocations (
  token_id CHAR(64) NOT NULL PRIMARY KEY,
  expires_at BIGINT UNSIGNED NOT NULL,
  INDEX idx_auth_token_revocations_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_preferences (
  user_id INT PRIMARY KEY,
  settings_json LONGTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_system_settings (
  id TINYINT PRIMARY KEY,
  scheduled_backups BOOLEAN NOT NULL DEFAULT TRUE,
  backup_interval_hours INT NOT NULL DEFAULT 24,
  backup_retention_count INT NOT NULL DEFAULT 14,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO admin_system_settings (id) VALUES (1)
ON DUPLICATE KEY UPDATE id = id;

CREATE TABLE IF NOT EXISTS privacy_settings (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  access_logging TINYINT(1) NOT NULL DEFAULT 1,
  privacy_monitoring TINYINT(1) NOT NULL DEFAULT 1,
  updated_by INT DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO privacy_settings (id) VALUES (1)
ON DUPLICATE KEY UPDATE id = id;

CREATE TABLE IF NOT EXISTS privacy_access_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT DEFAULT NULL,
  user_role VARCHAR(32) NOT NULL,
  action VARCHAR(64) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id VARCHAR(255) DEFAULT NULL,
  status ENUM('allowed', 'denied') NOT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_privacy_logs_created (created_at),
  INDEX idx_privacy_logs_status (status),
  INDEX idx_privacy_logs_action (action),
  INDEX idx_privacy_logs_role (user_role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS announcements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  target_roles JSON DEFAULT NULL,
  target_levels JSON DEFAULT NULL,
  priority VARCHAR(32) DEFAULT 'normal',
  created_by INT DEFAULT NULL,
  created_by_role VARCHAR(32) DEFAULT NULL,
  is_active TINYINT DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS submissions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  submission_type VARCHAR(64) NOT NULL,
  title VARCHAR(255) DEFAULT NULL,
  description TEXT DEFAULT NULL,
  status VARCHAR(64) DEFAULT 'pending',
  staff_comment TEXT DEFAULT NULL,
  officer_comment TEXT DEFAULT NULL,
  generated_pdf_path VARCHAR(1000) DEFAULT NULL,
  sentiment_score DECIMAL(7,2) DEFAULT NULL,
  sentiment_label VARCHAR(64) DEFAULT NULL,
  content_score DECIMAL(5,2) DEFAULT NULL,
  content_breakdown TEXT DEFAULT NULL,
  scoring_version VARCHAR(64) DEFAULT NULL,
  rule_score DECIMAL(5,2) DEFAULT NULL,
  rule_breakdown TEXT DEFAULT NULL,
  missing_categories TEXT DEFAULT NULL,
  missing_requirements TEXT DEFAULT NULL,
  paragraph_results TEXT DEFAULT NULL,
  requirements_complete TINYINT(1) DEFAULT NULL,
  evaluation_authority VARCHAR(32) DEFAULT NULL,
  evaluation_breakdown TEXT DEFAULT NULL,
  quality_score DECIMAL(5,2) DEFAULT NULL,
  quality_status VARCHAR(64) DEFAULT NULL,
  quality_label VARCHAR(64) DEFAULT NULL,
  needs_followup TINYINT(1) NOT NULL DEFAULT 0,
  submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP NULL DEFAULT NULL,
  approved_at TIMESTAMP NULL DEFAULT NULL,
  archive_at TIMESTAMP NULL DEFAULT NULL,
  archived_at TIMESTAMP NULL DEFAULT NULL,
  returned_at TIMESTAMP NULL DEFAULT NULL,
  finalized_at DATETIME DEFAULT NULL,
  export_available_at DATETIME DEFAULT NULL,
  finalization_batch_id VARCHAR(64) DEFAULT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  category VARCHAR(64) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(1000) DEFAULT NULL,
  file_size BIGINT UNSIGNED DEFAULT NULL,
  mime_type VARCHAR(128) DEFAULT NULL,
  status ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Pending',
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  retention_until DATETIME NOT NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at DATETIME DEFAULT NULL,
  source_submission_id INT DEFAULT NULL,
  INDEX idx_documents_scholar (scholar_id),
  INDEX idx_documents_archive (is_archived, retention_until),
  INDEX idx_documents_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS file_assets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  file_url VARCHAR(1000) NOT NULL,
  public_id VARCHAR(500) NOT NULL,
  resource_type VARCHAR(32) NOT NULL DEFAULT 'image',
  file_format VARCHAR(16) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_file_asset_url (file_url(255)),
  INDEX idx_file_assets_scholar (scholar_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS submission_media (
  id INT AUTO_INCREMENT PRIMARY KEY,
  submission_id INT NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  description TEXT DEFAULT NULL,
  approved_for_donor TINYINT(1) NOT NULL DEFAULT 0,
  approved_at TIMESTAMP NULL DEFAULT NULL,
  approved_by INT DEFAULT NULL,
  photo_path VARCHAR(1000) DEFAULT NULL,
  consent BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_at TIMESTAMP NULL DEFAULT NULL,
  retention_until DATETIME NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS grades (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  semester VARCHAR(32) NOT NULL,
  academic_year VARCHAR(32) NOT NULL,
  subject_name VARCHAR(255) NOT NULL,
  units DECIMAL(4,2) DEFAULT 0.00,
  grade DECIMAL(5,2) DEFAULT 0.00,
  grade_scale ENUM('k12', 'college') NOT NULL DEFAULT 'k12',
  education_level VARCHAR(32) DEFAULT NULL,
  grading_system_type VARCHAR(32) DEFAULT NULL,
  grade_direction VARCHAR(24) DEFAULT NULL,
  grade_scale_min DECIMAL(7,2) DEFAULT NULL,
  grade_scale_max DECIMAL(7,2) DEFAULT NULL,
  original_average DECIMAL(7,2) DEFAULT NULL,
  normalized_grade DECIMAL(7,2) DEFAULT NULL,
  grade_interpretation VARCHAR(64) DEFAULT NULL,
  proof_path VARCHAR(500) DEFAULT NULL,
  verification_status VARCHAR(64) DEFAULT 'pending',
  officer_comment TEXT DEFAULT NULL,
  approved_at DATETIME DEFAULT NULL,
  finalized_at DATETIME DEFAULT NULL,
  export_available_at DATETIME DEFAULT NULL,
  finalization_batch_id VARCHAR(64) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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

CREATE TABLE IF NOT EXISTS compliance_settings (
  id INT PRIMARY KEY,
  min_compliance DECIMAL(5,2) NOT NULL DEFAULT 50.00,
  allowed_missed INT NOT NULL DEFAULT 0,
  required_hours INT NOT NULL DEFAULT 30,
  missed_submission_deduction INT NOT NULL DEFAULT 5,
  service_hour_shortfall_deduction INT NOT NULL DEFAULT 2,
  late_duty_deduction INT NOT NULL DEFAULT 2,
  absent_duty_deduction INT NOT NULL DEFAULT 10,
  late_submission_deduction INT NOT NULL DEFAULT 10,
  negative_letter_deduction INT NOT NULL DEFAULT 1,
  quality_drop_deduction DECIMAL(4,2) NOT NULL DEFAULT 5.00,
  extra_service_bonus INT NOT NULL DEFAULT 2,
  good_maintenance_bonus INT NOT NULL DEFAULT 5,
  missed_submission_grace_count INT NOT NULL DEFAULT 0,
  late_submission_grace_count INT NOT NULL DEFAULT 2,
  recovery_enabled TINYINT(1) NOT NULL DEFAULT 1,
  early_submission_bonus DECIMAL(4,2) NOT NULL DEFAULT 0.50,
  service_hours_completion_bonus DECIMAL(4,2) NOT NULL DEFAULT 2.00,
  consecutive_early_bonus DECIMAL(4,2) NOT NULL DEFAULT 1.00,
  perfect_attendance_bonus DECIMAL(4,2) NOT NULL DEFAULT 0.50,
  monthly_recovery_cap DECIMAL(4,2) NOT NULL DEFAULT 2.00,
  policy_version INT NOT NULL DEFAULT 8,
  updated_by INT DEFAULT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO compliance_settings (id) VALUES (1)
ON DUPLICATE KEY UPDATE id = id;

CREATE TABLE IF NOT EXISTS compliance_incident_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  incident_type VARCHAR(64) NOT NULL,
  deduction_points INT NOT NULL DEFAULT 0,
  before_compliance DECIMAL(5,2) DEFAULT NULL,
  after_compliance DECIMAL(5,2) DEFAULT NULL,
  details TEXT DEFAULT NULL,
  triggered_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS compliance_bonus_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  bonus_type VARCHAR(64) NOT NULL,
  bonus_points INT NOT NULL DEFAULT 0,
  before_compliance DECIMAL(5,2) DEFAULT NULL,
  after_compliance DECIMAL(5,2) DEFAULT NULL,
  details TEXT DEFAULT NULL,
  triggered_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS scholar_interventions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  type VARCHAR(64) NOT NULL,
  note TEXT DEFAULT NULL,
  performed_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notification_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) DEFAULT NULL,
  recipient VARCHAR(255) NOT NULL,
  channel VARCHAR(32) NOT NULL,
  type VARCHAR(64) DEFAULT NULL,
  status VARCHAR(32) DEFAULT NULL,
  detail TEXT,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS data_consents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  purpose VARCHAR(128) NOT NULL,
  consented TINYINT(1) NOT NULL DEFAULT 0,
  consented_at TIMESTAMP NULL DEFAULT NULL,
  revoked_at TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_data_consent_user_purpose (user_id, purpose)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS privacy_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  request_type ENUM('export', 'deletion') NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  processed_at TIMESTAMP NULL DEFAULT NULL,
  processed_by INT DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  INDEX idx_privacy_requests_user (user_id),
  INDEX idx_privacy_requests_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  action VARCHAR(128) NOT NULL,
  module VARCHAR(128) DEFAULT NULL,
  details TEXT DEFAULT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  result VARCHAR(32) DEFAULT 'success',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  type VARCHAR(64) NOT NULL,
  due_date DATE DEFAULT NULL,
  recurring VARCHAR(32) DEFAULT NULL,
  instructions TEXT DEFAULT NULL,
  source VARCHAR(32) DEFAULT 'manual',
  created_by INT DEFAULT NULL,
  created_by_role VARCHAR(32) DEFAULT NULL,
  target_year_levels JSON DEFAULT NULL,
  is_active TINYINT DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS duties (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT DEFAULT NULL,
  location VARCHAR(255) DEFAULT NULL,
  duty_date DATE NOT NULL,
  time_start TIME DEFAULT NULL,
  time_end TIME DEFAULT NULL,
  target_audience JSON DEFAULT NULL,
  qr_token VARCHAR(255) DEFAULT NULL,
  status VARCHAR(32) DEFAULT 'upcoming',
  created_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS officer_duties (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  due_date DATE DEFAULT NULL,
  status VARCHAR(32) DEFAULT 'upcoming',
  created_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS duty_attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  duty_id INT NOT NULL,
  scholar_id VARCHAR(64) NOT NULL,
  status VARCHAR(32) DEFAULT 'present',
  method VARCHAR(32) DEFAULT 'manual',
  marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  marked_by_id INT DEFAULT NULL,
  check_out_at DATETIME DEFAULT NULL,
  is_makeup TINYINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

UPDATE duty_attendance
SET status = 'absent'
WHERE LOWER(TRIM(status)) = 'excused';

CREATE TABLE IF NOT EXISTS duty_makeup_permissions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scholar_id VARCHAR(64) NOT NULL,
  source_duty_id INT NOT NULL,
  makeup_duty_id INT NOT NULL,
  reason TEXT DEFAULT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'approved',
  approved_by INT DEFAULT NULL,
  approved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  used_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_makeup_permission (scholar_id, makeup_duty_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS staff_attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  staff_id INT DEFAULT NULL,
  staff_name VARCHAR(255) NOT NULL,
  role VARCHAR(64) DEFAULT NULL,
  duty VARCHAR(255) DEFAULT NULL,
  date DATETIME NOT NULL,
  status VARCHAR(32) DEFAULT 'present',
  method VARCHAR(32) DEFAULT 'manual',
  marked_by VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS officer_attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  officer_id INT NOT NULL,
  duty_id INT NOT NULL,
  check_in DATETIME DEFAULT NULL,
  check_out DATETIME DEFAULT NULL,
  method VARCHAR(32) DEFAULT 'manual',
  marked_by VARCHAR(255) DEFAULT NULL,
  remarks TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS scholar_groups (
  id INT AUTO_INCREMENT PRIMARY KEY,
  group_name VARCHAR(255) NOT NULL,
  description TEXT DEFAULT NULL,
  created_by INT DEFAULT NULL,
  assigned_staff_id INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS scholar_group_members (
  id INT AUTO_INCREMENT PRIMARY KEY,
  group_id INT NOT NULL,
  scholar_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS duty_group_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  duty_id INT NOT NULL,
  group_id INT NOT NULL,
  assigned_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS officer_year_level_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  officer_id INT NOT NULL,
  year_level VARCHAR(64) NOT NULL,
  assigned_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_officer_year_level (officer_id, year_level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS officer_notification_preferences (
  officer_id INT PRIMARY KEY,
  new_submissions BOOLEAN NOT NULL DEFAULT TRUE,
  pending_reviews BOOLEAN NOT NULL DEFAULT TRUE,
  deadlines BOOLEAN NOT NULL DEFAULT TRUE,
  returned_submissions BOOLEAN NOT NULL DEFAULT TRUE,
  announcements BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS staff_notification_preferences_v2 (
  staff_id INT PRIMARY KEY,
  announcements BOOLEAN NOT NULL DEFAULT TRUE,
  task_assignments BOOLEAN NOT NULL DEFAULT TRUE,
  duty_attendance BOOLEAN NOT NULL DEFAULT TRUE,
  submission_updates BOOLEAN NOT NULL DEFAULT TRUE,
  makeup_requests BOOLEAN NOT NULL DEFAULT TRUE,
  system_updates BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
