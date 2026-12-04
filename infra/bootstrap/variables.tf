variable "azure_subscription_id" {
  description = "Azure subscription to deploy into"
  type        = string
}

variable "azure_location" {
  type    = string
  default = "germanywestcentral"
}

variable "aws_region" {
  type    = string
  default = "eu-central-1"
}

variable "github_subject_base" {
  description = "Start of GitHub's OIDC subject: repo:OWNER@OWNER_ID/REPO@REPO_ID"
  type        = string
  default     = "repo:Fatih-Atess@205365623/turkce-ingilizce-sozluk@1481896193"
}