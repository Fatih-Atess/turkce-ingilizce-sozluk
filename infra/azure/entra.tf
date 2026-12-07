# One stack reading another stack's outputs: the Entra app ids were created
# by the bootstrap stack, whose state is in S3. terraform_remote_state reads
# that state (read-only), so the ids are never copied by hand.
data "terraform_remote_state" "bootstrap" {
  backend = "s3"
  config = {
    bucket = "sozluk-tfstate-986293906654"
    key    = "bootstrap/terraform.tfstate"
    region = "eu-central-1"
  }
}

locals {
  entra = data.terraform_remote_state.bootstrap.outputs
}

# The front end needs these at build time (the deploy workflow reads them)
output "entra_tenant_id" {
  value = local.entra.azure_tenant_id
}

output "spa_client_id" {
  value = local.entra.spa_client_id
}

output "api_scope" {
  value = local.entra.api_scope
}
