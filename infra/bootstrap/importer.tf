# The AWS Lambda's identity in Entra ID, and the vault that holds its secret.
# In the bootstrap stack because creating Entra apps needs directory rights.

# An app registration for a MACHINE (no users sign in to it)
resource "azuread_application" "importer" {
  display_name     = "sozluk-importer"
  sign_in_audience = "AzureADMyOrg"
  owners           = [data.azuread_client_config.current.object_id]
}

resource "azuread_service_principal" "importer" {
  client_id = azuread_application.importer.client_id
}

# The importer's password (client secret). Created by Terraform and written
# straight into AWS Secrets Manager below: no human ever copies it.
resource "azuread_application_password" "importer" {
  application_id = azuread_application.importer.id
  display_name   = "aws-lambda"
}

# Give the importer the API's "Importer.Write" app role. For an application,
# this assignment IS the admin consent.
resource "azuread_app_role_assignment" "importer_write" {
  app_role_id         = azuread_service_principal.api.app_role_ids["Importer.Write"]
  principal_object_id = azuread_service_principal.importer.object_id
  resource_object_id  = azuread_service_principal.api.object_id
}

# ---------- AWS Secrets Manager: the AWS-side vault ----------
resource "aws_secretsmanager_secret" "importer" {
  name                    = "sozluk/importer-entra"
  description             = "Entra ID client credentials the importer Lambda uses to call the Azure API"
  recovery_window_in_days = 0 # delete immediately on destroy (so it can be recreated)
}

resource "aws_secretsmanager_secret_version" "importer" {
  secret_id = aws_secretsmanager_secret.importer.id
  secret_string = jsonencode({
    tenantId     = data.azurerm_client_config.current.tenant_id
    clientId     = azuread_application.importer.client_id
    clientSecret = azuread_application_password.importer.value
    scope        = "api://${azuread_application.api.client_id}/.default" # "all roles I was granted"
  })
}

# ---------- Outputs read by the other stacks ----------
output "importer_secret_arn" {
  value = aws_secretsmanager_secret.importer.arn # the ADDRESS of the secret, not its value
}

output "gha_apply_principal_id" {
  value = azuread_service_principal.gha["apply"].object_id
}
