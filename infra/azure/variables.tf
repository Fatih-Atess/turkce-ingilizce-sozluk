variable "api_image" {
  description = "Full container image reference, set by the pipeline (ghcr.io/owner/sozluk-api:<commit sha>)"
  type        = string
}

variable "location" {
  type    = string
  default = "germanywestcentral"
}

# Static Web Apps only runs in a few regions; West Europe is the closest
variable "web_location" {
  type    = string
  default = "eastus2"
}

variable "sql_location" {
  type    = string
  default = "swedencentral"
}
