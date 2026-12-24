#!/usr/bin/env bash
# Build the frontend and publish it to S3 + CloudFront.
# Reads bucket name, distribution id, API url, and VAPID key from the
# CloudFormation stack outputs — no manual copying needed.
set -euo pipefail

STACK_NAME="${STACK_NAME:-ChoicesWebApp}"

echo "Reading stack outputs from '$STACK_NAME'…"
get_output() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

# Prefer the CloudFront /api path (same-origin, WAF, edge cache); fall back
# to the raw Function URL for stacks predating the ApiBaseUrl output.
API_URL="$(get_output ApiBaseUrl)"
if [ -z "$API_URL" ] || [ "$API_URL" = "None" ]; then
  API_URL="$(get_output ApiUrl)"
fi
VAPID_PUBLIC_KEY="$(get_output VapidPublicKey)"
BUCKET="$(get_output SiteBucketName)"
DIST_ID="$(get_output DistributionId)"
SITE_URL="$(get_output SiteUrl)"

# Absent when the stack has accounts disabled (HasCognito=false) -> "None";
# empty values keep the sign-in UI hidden.
COGNITO_DOMAIN="$(get_output CognitoDomain)"
COGNITO_CLIENT_ID="$(get_output UserPoolClientId)"
[ "$COGNITO_DOMAIN" = "None" ] && COGNITO_DOMAIN=""
[ "$COGNITO_CLIENT_ID" = "None" ] && COGNITO_CLIENT_ID=""

APPLE_SIGNIN_ENABLED="$(get_output AppleSignInEnabled)"
[ "$APPLE_SIGNIN_ENABLED" = "None" ] && APPLE_SIGNIN_ENABLED="false"

# "true" only when the stack holds a Places key ("None" on older stacks).
PLACES_ENABLED="$(get_output PlacesEnabled)"
[ "$PLACES_ENABLED" = "None" ] && PLACES_ENABLED="false"
AI_ENABLED="$(get_output AiEnabled)"
[ "$AI_ENABLED" = "None" ] && AI_ENABLED="false"

if [ -z "$BUCKET" ] || [ "$BUCKET" = "None" ]; then
  echo "ERROR: SiteBucketName output not found. Did you run 'sam deploy' with the latest template?" >&2
  exit 1
fi

echo "Building frontend…"
# Tip links come from the caller's environment (GitHub Actions repo vars);
# empty values leave the tip UI hidden.
( cd frontend && \
  printf 'VITE_API_URL=%s\nVITE_VAPID_PUBLIC_KEY=%s\nVITE_TIP_VENMO_URL=%s\nVITE_TIP_STRIPE_URL=%s\nVITE_COGNITO_DOMAIN=%s\nVITE_COGNITO_CLIENT_ID=%s\nVITE_PLACES_ENABLED=%s\nVITE_AI_ENABLED=%s\nVITE_RUM_MONITOR_ID=%s\nVITE_RUM_REGION=%s\nVITE_RUM_IDENTITY_POOL_ID=%s\nVITE_RUM_GUEST_ROLE_ARN=%s\nVITE_APPLE_SIGNIN_ENABLED=%s\n' \
    "$API_URL" "$VAPID_PUBLIC_KEY" "${VITE_TIP_VENMO_URL:-}" "${VITE_TIP_STRIPE_URL:-}" \
    "$COGNITO_DOMAIN" "$COGNITO_CLIENT_ID" "$PLACES_ENABLED" "$AI_ENABLED" \
    "${VITE_RUM_MONITOR_ID:-}" "${VITE_RUM_REGION:-}" "${VITE_RUM_IDENTITY_POOL_ID:-}" "${VITE_RUM_GUEST_ROLE_ARN:-}" "$APPLE_SIGNIN_ENABLED" > .env && \
  npm run build )

echo "Uploading to s3://$BUCKET …"
aws s3 sync frontend/dist/ "s3://$BUCKET" --delete

echo "Invalidating CloudFront cache ($DIST_ID)…"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null

echo ""
echo "✅ Deployed. Your web app:"
echo "   $SITE_URL"
