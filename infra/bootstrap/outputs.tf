output "azure_state_resource_group" {
  value = azurerm_resource_group.tfstate.name
}

output "azure_state_storage_account" {
  value = azurerm_storage_account.tfstate.name
}

output "aws_state_bucket" {
  value = aws_s3_bucket.tfstate.bucket
}