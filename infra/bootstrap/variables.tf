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

variable "github_repo" {
  description = "owner/name of the GitHub repository"
  type        = string
}