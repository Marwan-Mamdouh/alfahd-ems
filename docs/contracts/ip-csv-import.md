# IP CSV import

Admins submit a UTF-8 CSV file to `POST /ip-addresses/import` as multipart field `file`.
An optional UTF-8 BOM is ignored. The header must contain `address`; `notes` is optional.
Other columns are ignored and cannot set server-owned fields. New addresses are FREE,
unarchived, and have no customer. Address and notes fields are trimmed. This parser treats
commas as field separators; quoted fields containing commas or newlines are not supported.

The limit is 5 MiB and 5,000 nonblank data rows. Blank lines are ignored; error row numbers
refer to physical lines in the original file, including the header and blank lines. Example:

```csv
address,notes
192.0.2.1,Example address
192.0.2.2,
```

Submission returns `{ jobId }`. Requester/admin job polling returns inserted and skipped counts
and errors containing `row`, `address`, and a client-safe `reason`. Duplicate addresses are
skips. Valid non-duplicate rows are validated in memory and inserted in a single atomic
PostgreSQL transaction via set-based batch `INSERT ... ON CONFLICT DO NOTHING` alongside batch
`CREATE` `ip_history` rows tagged with the job ID; partial-file commits cannot occur, and job
retries reconstruct completed counts from `ip_history` without writing to the deprecated
`ip_import_row_outcomes` table. Errors are logged server-side without database details.
