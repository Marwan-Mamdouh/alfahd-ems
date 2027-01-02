#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: backup-pg-to-r2.sh --env <prod|staging> [--retention-days <N>] [--deploy-root <dir>] [--dry-run]

Options:
  --env <prod|staging>     Target Compose environment to back up (required).
  --retention-days <N>     Days to retain dumps in R2 (default: 14 for prod, 7 for staging).
  --deploy-root <dir>      Root directory containing edge/, prod/, staging/, scripts/.
                           Defaults to the parent directory of this script.
  --dry-run                Print planned backup and prune actions without executing them.
  -h, --help               Show this help message.
EOF
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_NAME=""
RETENTION_DAYS=""
DRY_RUN=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)
      if [[ $# -lt 2 ]]; then
        echo "Error: --env requires a value." >&2
        usage >&2
        exit 1
      fi
      ENV_NAME="$2"
      shift 2
      ;;
    --retention-days)
      if [[ $# -lt 2 ]]; then
        echo "Error: --retention-days requires a value." >&2
        usage >&2
        exit 1
      fi
      RETENTION_DAYS="$2"
      shift 2
      ;;
    --deploy-root)
      if [[ $# -lt 2 ]]; then
        echo "Error: --deploy-root requires a value." >&2
        usage >&2
        exit 1
      fi
      DEPLOY_ROOT="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

case "$ENV_NAME" in
  prod)
    DEFAULT_RETENTION=14
    ;;
  staging)
    DEFAULT_RETENTION=7
    ;;
  *)
    echo "Error: --env must be 'prod' or 'staging'." >&2
    usage >&2
    exit 1
    ;;
esac

if [[ -z "$RETENTION_DAYS" ]]; then
  RETENTION_DAYS="$DEFAULT_RETENTION"
fi

if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || [[ "$RETENTION_DAYS" -le 0 ]]; then
  echo "Error: --retention-days must be a positive integer." >&2
  exit 1
fi

load_env_file() {
  local env_file="$1"
  if [[ -f "$env_file" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
      if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
        local key="${BASH_REMATCH[1]}"
        local val="${BASH_REMATCH[2]}"
        # Strip matching surrounding single or double quotes.
        if [[ "$val" =~ ^\"(.*)\"$ ]]; then
          val="${BASH_REMATCH[1]}"
        elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
          val="${BASH_REMATCH[1]}"
        fi
        # Do not override variables already provided in the caller environment.
        if [[ -z "${!key+x}" ]]; then
          export "${key}=${val}"
        fi
      fi
    done < "$env_file"
  fi
}

STACK_DIR="${DEPLOY_ROOT}/${ENV_NAME}"
COMPOSE_FILE="${STACK_DIR}/docker-compose.yml"
STACK_ENV_FILE="${STACK_DIR}/.env"
BACKUP_ENV_FILE="${DEPLOY_ROOT}/scripts/.env.backup"

load_env_file "$STACK_ENV_FILE"
load_env_file "$BACKUP_ENV_FILE"

POSTGRES_USER="${POSTGRES_USER:-}"
POSTGRES_DB="${POSTGRES_DB:-}"
R2_ENDPOINT_URL="${R2_ENDPOINT_URL:-}"
R2_BUCKET="${R2_BUCKET:-}"
TIMESTAMP="$(date -u +'%Y%m%dT%H%M%SZ')"

if [[ "$DRY_RUN" -eq 1 ]]; then
  POSTGRES_USER="${POSTGRES_USER:-<from ${STACK_ENV_FILE}>}"
  POSTGRES_DB="${POSTGRES_DB:-<from ${STACK_ENV_FILE}>}"
  R2_BUCKET="${R2_BUCKET:-<from ${BACKUP_ENV_FILE}>}"
  R2_ENDPOINT_URL="${R2_ENDPOINT_URL:-<from ${BACKUP_ENV_FILE}>}"
  echo "[dry-run] env=${ENV_NAME}"
  echo "[dry-run] compose_file=${COMPOSE_FILE}"
  echo "[dry-run] postgres_user=${POSTGRES_USER}"
  echo "[dry-run] postgres_db=${POSTGRES_DB}"
  echo "[dry-run] retention_days=${RETENTION_DAYS}"
  echo "[dry-run] dump_target=s3://${R2_BUCKET}/${ENV_NAME}/${POSTGRES_DB}-${TIMESTAMP}.dump"
  echo "[dry-run] r2_endpoint=${R2_ENDPOINT_URL}"
  echo "[dry-run] prune_prefix=${ENV_NAME}/"
  exit 0
fi

for required_var in POSTGRES_USER POSTGRES_DB R2_ENDPOINT_URL R2_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  if [[ -z "${!required_var:-}" ]]; then
    echo "Error: required variable ${required_var} is not set." >&2
    exit 1
  fi
done

export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "Error: compose file not found: ${COMPOSE_FILE}" >&2
  exit 1
fi

TMP_DUMP="$(mktemp -t "alfahd-${ENV_NAME}-XXXXXX.dump")"
cleanup() {
  rm -f "$TMP_DUMP"
}
trap cleanup EXIT

OBJECT_KEY="${ENV_NAME}/${POSTGRES_DB}-${TIMESTAMP}.dump"
S3_URI="s3://${R2_BUCKET}/${OBJECT_KEY}"

echo "[backup] Dumping ${POSTGRES_DB} from ${ENV_NAME}..."
docker compose -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl \
  > "$TMP_DUMP"

if [[ ! -s "$TMP_DUMP" ]]; then
  echo "Error: pg_dump produced an empty file for ${ENV_NAME}/${POSTGRES_DB}." >&2
  exit 1
fi

echo "[backup] Uploading dump to ${S3_URI}..."
aws s3 cp "$TMP_DUMP" "$S3_URI" --endpoint-url "$R2_ENDPOINT_URL"

# Prune objects older than RETENTION_DAYS under <env>/ using ISO-8601 UTC comparison.
CUTOFF_ISO="$(date -u -d "${RETENTION_DAYS} days ago" +'%Y-%m-%dT%H:%M:%SZ')"
echo "[backup] Pruning objects under ${ENV_NAME}/ older than ${CUTOFF_ISO} (${RETENTION_DAYS} days)..."

EXPIRED_KEYS="$(
  aws s3api list-objects-v2 \
    --bucket "$R2_BUCKET" \
    --prefix "${ENV_NAME}/" \
    --endpoint-url "$R2_ENDPOINT_URL" \
    --query "Contents[?LastModified<'${CUTOFF_ISO}'].Key" \
    --output text
)"

if [[ -n "$EXPIRED_KEYS" && "$EXPIRED_KEYS" != "None" ]]; then
  while IFS= read -r key; do
    [[ -z "$key" ]] && continue
    echo "[backup] Deleting expired dump: s3://${R2_BUCKET}/${key}"
    aws s3 rm "s3://${R2_BUCKET}/${key}" --endpoint-url "$R2_ENDPOINT_URL"
  done < <(printf '%s\n' "$EXPIRED_KEYS" | tr '\t' '\n')
else
  echo "[backup] No expired dumps found under ${ENV_NAME}/."
fi

echo "[backup] Completed ${ENV_NAME} backup successfully."
