output "upload_bucket" {
  value = aws_s3_bucket.uploads.bucket
}

output "importer_function" {
  value = aws_lambda_function.importer.function_name
}

output "presigner_access_key_id" {
  value = aws_iam_access_key.presigner.id
}

# Read by the Azure stack and stored in Azure Key Vault. "sensitive" keeps it
# out of logs; it exists only in the encrypted, private state file.
output "presigner_secret_access_key" {
  value     = aws_iam_access_key.presigner.secret
  sensitive = true
}
