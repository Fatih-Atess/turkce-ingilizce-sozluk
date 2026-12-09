data "aws_caller_identity" "current" {}

# Values produced by the other stacks, read from their state files
data "terraform_remote_state" "bootstrap" {
  backend = "s3"
  config = {
    bucket = "sozluk-tfstate-986293906654"
    key    = "bootstrap/terraform.tfstate"
    region = "eu-central-1"
  }
}

# The Azure stack's state lives in Azure Storage (read with Entra auth)
data "terraform_remote_state" "azure" {
  backend = "azurerm"
  config = {
    resource_group_name  = "rg-sozluk-tfstate"
    storage_account_name = "sozluktfstateesu3nr"
    container_name       = "tfstate"
    key                  = "azure/terraform.tfstate"
    use_azuread_auth     = true
  }
}

locals {
  account_id          = data.aws_caller_identity.current.account_id
  importer_secret_arn = data.terraform_remote_state.bootstrap.outputs.importer_secret_arn
  # try(): on a brand-new environment the Azure stack has no outputs yet
  # (AWS is applied first); the next deploy fills these in.
  web_url = try(data.terraform_remote_state.azure.outputs.web_url, "")
  api_url = try(data.terraform_remote_state.azure.outputs.api_url, "")
}
