# File export and backup

Files live in a private R2 bucket. The database lives in D1. A full copy needs both. Only Superadmins can do this.

## Check the storage meter

Settings > Storage shows used space against the 10 GB free limit. A banner appears at 8 GB. Nothing is hard-deleted, so the number only goes up. Plan the next step (a second bucket or the paid plan) before 10 GB.

## Export from the app

Use Chrome or Edge on a computer. Phones and Safari cannot do this; use rclone below.

1. Open Settings > Storage.
2. Choose **Download file list** to save the list as CSV or JSON. Keep it with the export.
3. Choose **Export all files** and pick an empty folder.
4. Wait until it finishes. You can cancel and start again; files already in the folder with the same size are skipped.

Files land in readable folders: `Library/<Company|Lab|Both>/<category>/` for library documents and `<Module>/<yyyy-mm>/` for everything else. Both actions are written to the audit log with the file count.

## Copy the whole bucket with rclone

Use this to move servers, to back up, or when the app export cannot run.

1. In the Cloudflare dashboard open R2 > Manage API tokens and create a token with **Object Read only** for the bucket. Note the Access Key ID, Secret Access Key and your account ID.
2. Install rclone and add this to `~/.config/rclone/rclone.conf`:

```
[r2]
type = s3
provider = Cloudflare
access_key_id = <ACCESS_KEY_ID>
secret_access_key = <SECRET_ACCESS_KEY>
endpoint = https://<ACCOUNT_ID>.r2.cloudflarestorage.com
acl = private
```

3. Copy the bucket:

```
rclone copy r2:<BUCKET_NAME> ./big-brain-files --progress --checksum
```

Files keep their R2 keys as names (`library/fil_...`, `chat/fil_...`). To get readable names, use the in-app export instead. Never commit the config file or share the key. Delete the token when you are done.

## Export the database

```
wrangler d1 export <DATABASE_NAME> --remote --output big-brain.sql
```

Run it from `apps/api`. The dump holds every table, including the `files` rows with their `r2_key`. Treat it as confidential: it has personal and finance data. Store it somewhere private, next to the file copy.

## Restore

1. Create the new bucket and put the files back with the same keys:

```
rclone copy ./big-brain-files r2:<NEW_BUCKET_NAME> --progress --checksum
```

2. Create a new D1 database and apply the migrations, then import the dump:

```
wrangler d1 execute <NEW_DATABASE_NAME> --remote --file big-brain.sql
```

3. Point the Worker bindings (`DB` and `FILES`) at the new database and bucket and deploy.
4. Check that a library document opens and a chat attachment downloads.

Notes:

- File rows keep their `r2_key`, so nothing in the database needs rewriting when the keys are copied unchanged.
- The `bucket` column says which bucket holds a file. Keep it matching the real bucket if you split files across buckets.
- Files from the in-app export have readable names, not R2 keys. To restore from them, use the file list: each row has `r2Key` and `path`, so a script can upload every `path` to its `r2Key`.
- D1 Time Travel covers only the last 7 days. The dump is the longer backup.
