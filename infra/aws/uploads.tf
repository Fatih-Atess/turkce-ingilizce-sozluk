# PRIVATE bucket for uploaded word lists (uploads/) and the reports the
# Lambda produces (reports/). Nobody can read it from the internet.
resource "aws_s3_bucket" "uploads" {
  bucket        = "sozluk-uploads-${local.account_id}"
  force_destroy = true # terraform destroy may delete it even when files are inside
}

resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket                  = aws_s3_bucket.uploads.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# CORS: the browser uploads DIRECTLY to S3 (with a pre-signed URL), so S3 must
# allow PUT requests coming from our web pages. Nothing else is allowed.
resource "aws_s3_bucket_cors_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  cors_rule {
    allowed_methods = ["PUT"]
    allowed_origins = compact([local.web_url, "http://localhost:5173"])
    allowed_headers = ["content-type"]
    max_age_seconds = 3000
  }
}

# Keep costs and clutter at zero: files are deleted after 30 days
resource "aws_s3_bucket_lifecycle_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  rule {
    id     = "expire-old-files"
    status = "Enabled"
    filter {}
    expiration {
      days = 30
    }
  }
}

# THE EVENT: every new .csv under uploads/ invokes the Lambda
resource "aws_s3_bucket_notification" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.importer.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "uploads/"
    filter_suffix       = ".csv"
  }
  depends_on = [aws_lambda_permission.s3_invoke]
}

# ---------- The API's upload signer ----------
# A pre-signed URL carries the permissions of whoever SIGNED it. So the
# signer gets exactly one permission: put files into uploads/. Its access key
# is stored in Azure Key Vault by the Azure stack.
resource "aws_iam_user" "presigner" {
  name = "sozluk-api-presigner"
}

data "aws_iam_policy_document" "presigner" {
  statement {
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/uploads/*"]
  }
}

resource "aws_iam_user_policy" "presigner" {
  name   = "put-uploads-only"
  user   = aws_iam_user.presigner.name
  policy = data.aws_iam_policy_document.presigner.json
}

resource "aws_iam_access_key" "presigner" {
  user = aws_iam_user.presigner.name
}
