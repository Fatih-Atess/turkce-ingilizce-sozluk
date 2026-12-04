output "azure_state_resource_group" {
  value = azurerm_resource_group.tfstate.name
}

output "azure_state_storage_account" {
  value = azurerm_storage_account.tfstate.name
}

output "aws_state_bucket" {
  value = aws_s3_bucket.tfstate.bucket
}

output "azure_tenant_id" {
  value = data.azurerm_client_config.current.tenant_id
}
output "azure_plan_client_id" {
  value = azuread_application.gha["plan"].client_id
}
output "azure_apply_client_id" {
  value = azuread_application.gha["apply"].client_id
}
output "aws_plan_role_arn" {
  value = aws_iam_role.gha["plan"].arn
}
output "aws_apply_role_arn" {
  value = aws_iam_role.gha["apply"].arn
}