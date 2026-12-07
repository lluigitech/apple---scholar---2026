-- Phase 2: DistilBERT weighted hybrid correspondence evaluation.
-- Review and execute manually against an isolated/test database first.
-- This migration does not assign a scoring version to historical submissions.

ALTER TABLE submissions
  MODIFY COLUMN content_score DECIMAL(5,2) DEFAULT NULL,
  MODIFY COLUMN quality_score DECIMAL(5,2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS scoring_version VARCHAR(64) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS rule_score DECIMAL(5,2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS rule_breakdown TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS missing_categories TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS missing_requirements TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS paragraph_results TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS requirements_complete TINYINT(1) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS evaluation_authority VARCHAR(32) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS evaluation_breakdown TEXT DEFAULT NULL;

-- Preserve existing sentiment_score/sentiment_label and content_breakdown.
-- Do not backfill either sentiment or scoring_version for legacy records.
