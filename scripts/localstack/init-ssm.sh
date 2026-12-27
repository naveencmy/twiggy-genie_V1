#!/usr/bin/env bash
set -euo pipefail

ENDPOINT="${AWS_ENDPOINT_URL:-http://localhost:4566}"
PREFIX="/twiggy-genie/local"

DB_URL="${DATABASE_URL:-postgresql://user:password@localhost:5432/neondb?sslmode=verify-full}"
JWT_SECRET_VAL="${JWT_SECRET:-replace-with-local-jwt-secret}"
GROQ_KEY="${GROQ_API_KEY:-replace-with-local-groq-key}"

aws ssm put-parameter --endpoint-url "$ENDPOINT" --name "$PREFIX/DATABASE_URL" --type "SecureString" --value "$DB_URL" --overwrite
aws ssm put-parameter --endpoint-url "$ENDPOINT" --name "$PREFIX/JWT_SECRET" --type "SecureString" --value "$JWT_SECRET_VAL" --overwrite
aws ssm put-parameter --endpoint-url "$ENDPOINT" --name "$PREFIX/GROQ_API_KEY" --type "SecureString" --value "$GROQ_KEY" --overwrite

echo "Seeded LocalStack SSM SecureString parameters under $PREFIX"
