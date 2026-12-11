# The event-driven function: S3 upload -> Lambda -> Azure API

# Terraform zips the bundled code (built by "npm run build" in the pipeline).
# When the code changes, the hash changes and Terraform uploads the new zip.
data "archive_file" "importer" {
  type        = "zip"
  source_file = "${path.module}/../../functions/importer/dist/index.mjs"
  output_path = "${path.module}/.build/importer.zip"
}

# Lambda writes its console.log output here; keep it for 7 days only
resource "aws_cloudwatch_log_group" "importer" {
  name              = "/aws/lambda/sozluk-importer"
  retention_in_days = 7
}

# The Lambda's own IAM role. Trust policy: only the Lambda service may use it.
data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "importer" {
  name               = "sozluk-importer-lambda"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
}

# Least privilege: exactly what the function does, on exactly these resources
data "aws_iam_policy_document" "importer" {
  statement {
    sid       = "ReadUploads"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/uploads/*"]
  }
  statement {
    sid       = "WriteReports"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/reports/*"]
  }
  statement {
    sid       = "ReadItsSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [local.importer_secret_arn]
  }
  statement {
    sid       = "WriteLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.importer.arn}:*"]
  }
}

resource "aws_iam_role_policy" "importer" {
  name   = "importer"
  role   = aws_iam_role.importer.id
  policy = data.aws_iam_policy_document.importer.json
}

resource "aws_lambda_function" "importer" {
  function_name    = "sozluk-importer"
  role             = aws_iam_role.importer.arn
  runtime          = "nodejs22.x"
  handler          = "index.handler" # file index.mjs, exported function "handler"
  filename         = data.archive_file.importer.output_path
  source_code_hash = data.archive_file.importer.output_base64sha256
  timeout          = 60
  memory_size      = 256

  # Only ADDRESSES here (not secrets): the secret's ARN and the API's URL
  environment {
    variables = {
      SECRET_ARN = local.importer_secret_arn
      API_URL    = local.api_url
    }
  }

  depends_on = [aws_cloudwatch_log_group.importer, aws_iam_role_policy.importer]
}

# Resource-based permission: S3 (only from OUR bucket and account) may invoke it
resource "aws_lambda_permission" "s3_invoke" {
  statement_id   = "AllowS3Invoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.importer.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.uploads.arn
  source_account = local.account_id
}
