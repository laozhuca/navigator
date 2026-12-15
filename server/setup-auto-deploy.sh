#!/usr/bin/env bash
# One-time setup so GitHub deploys the reply server by itself (.github/workflows/deploy-server.yml).
# Run once from Cloud Shell, after the first deploy with deploy.sh:
#
#   PROJECT=your-project server/setup-auto-deploy.sh
#
# No key is stored anywhere: GitHub proves who it is with a short-lived token (Workload
# Identity Federation). Only workflows of this repository, running on main, are trusted, and
# they act as a service account that can deploy this service and nothing more. Safe to run again.
set -euo pipefail

PROJECT="${PROJECT:?Set PROJECT to the Google Cloud project to deploy to}"
REPO="${REPO:-laozhuca/navigator}"
SECRET="${SECRET:-NAVIGATOR_OPENROUTER_KEY}"
POOL=github
PROVIDER=github
ACCOUNT=navigator-deployer
EMAIL="${ACCOUNT}@${PROJECT}.iam.gserviceaccount.com"
number="$(gcloud projects describe "${PROJECT}" --format='value(projectNumber)')"
runtime="${number}-compute@developer.gserviceaccount.com"

gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  --project="${PROJECT}" --quiet

# the account GitHub acts as
gcloud iam service-accounts describe "${EMAIL}" --project="${PROJECT}" >/dev/null 2>&1 ||
  gcloud iam service-accounts create "${ACCOUNT}" --project="${PROJECT}" --display-name="Navigator deploys from GitHub"
# what a source deploy needs: Cloud Run, a Cloud Build of the source, its upload and image
for role in roles/run.admin roles/cloudbuild.builds.editor roles/storage.admin roles/artifactregistry.writer \
            roles/serviceusage.serviceUsageConsumer roles/logging.viewer; do
  gcloud projects add-iam-policy-binding "${PROJECT}" --quiet --condition=None \
    --member="serviceAccount:${EMAIL}" --role="${role}" >/dev/null
done
# to run the service, and its build, as the project's default account
gcloud iam service-accounts add-iam-policy-binding "${runtime}" --project="${PROJECT}" --quiet \
  --member="serviceAccount:${EMAIL}" --role=roles/iam.serviceAccountUser >/dev/null
# to name the key's secret in the service (its value stays readable only by the service)
gcloud secrets add-iam-policy-binding "${SECRET}" --project="${PROJECT}" --quiet \
  --member="serviceAccount:${EMAIL}" --role=roles/secretmanager.viewer >/dev/null

# trust GitHub's tokens, for this repository's main branch only
gcloud iam workload-identity-pools describe "${POOL}" --project="${PROJECT}" --location=global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create "${POOL}" --project="${PROJECT}" --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe "${PROVIDER}" --project="${PROJECT}" --location=global \
    --workload-identity-pool="${POOL}" >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc "${PROVIDER}" --project="${PROJECT}" --location=global \
    --workload-identity-pool="${POOL}" --display-name="GitHub" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='${REPO}' && assertion.ref=='refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "${EMAIL}" --project="${PROJECT}" --quiet \
  --member="principalSet://iam.googleapis.com/projects/${number}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" \
  --role=roles/iam.workloadIdentityUser >/dev/null

# tell the workflow where to deploy: repository secrets, so the public logs never show them
provider="projects/${number}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}"
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1 &&
   gh secret set GCP_PROJECT --repo "${REPO}" --body "${PROJECT}" &&
   gh secret set GCP_WIF_PROVIDER --repo "${REPO}" --body "${provider}" &&
   gh secret set GCP_DEPLOYER --repo "${REPO}" --body "${EMAIL}"; then
  echo "Repository secrets set."
else
  echo
  echo "Add these three at https://github.com/${REPO}/settings/secrets/actions (New repository secret):"
  echo "  GCP_PROJECT       ${PROJECT}"
  echo "  GCP_WIF_PROVIDER  ${provider}"
  echo "  GCP_DEPLOYER      ${EMAIL}"
  echo "(or sign in with 'gh auth login' and run this script again)"
fi

# and deploy what is on main now, so nothing waits for the next change
echo
"$(dirname "$0")/deploy.sh"
echo
echo "Done. From now on GitHub deploys the reply server whenever its code changes on main."
