DELETE FROM advisor_bind_requests abr
USING advisor_bind_requests newer
WHERE abr.registration_id = newer.registration_id
  AND abr.advisor_id = newer.advisor_id
  AND abr.created_at < newer.created_at;

DELETE FROM advisor_bind_requests abr
USING advisor_bind_requests same_ts
WHERE abr.registration_id = same_ts.registration_id
  AND abr.advisor_id = same_ts.advisor_id
  AND abr.created_at = same_ts.created_at
  AND abr.id < same_ts.id;

ALTER TABLE advisor_bind_requests
  ADD CONSTRAINT advisor_bind_requests_registration_advisor_unique
  UNIQUE (registration_id, advisor_id);
