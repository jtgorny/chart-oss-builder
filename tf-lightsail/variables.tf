variable "aws_region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "us-east-1"
}

variable "aws_profile" {
  description = "Optional AWS CLI profile name. Use null to rely on environment credentials."
  type        = string
  default     = null
}

variable "project_name" {
  description = "Project/application name."
  type        = string
  default     = "chart-override-builder"
}

variable "environment" {
  description = "Environment name (dev/stage/prod)."
  type        = string
  default     = "dev"
}

variable "service_name" {
  description = "Lightsail container service name. Must be unique per region/account."
  type        = string
  default     = "chart-override-builder"
}

variable "service_power" {
  description = "Lightsail service power size."
  type        = string
  default     = "nano"
}

variable "service_scale" {
  description = "Number of Lightsail container service nodes."
  type        = number
  default     = 1
}

variable "container_name" {
  description = "Container name within deployment."
  type        = string
  default     = "app"
}

variable "container_port" {
  description = "Application port exposed by the container."
  type        = number
  default     = 3000
}

variable "health_check_path" {
  description = "Public endpoint health check path."
  type        = string
  default     = "/api/health"
}

variable "image_tag" {
  description = "Image tag deployed from ECR."
  type        = string
  default     = "latest"
}

variable "container_environment" {
  description = "Environment variables for container runtime."
  type        = map(string)
  default     = {}
}

variable "ecr_repository_name" {
  description = "ECR repository name where image is pushed."
  type        = string
  default     = "chart-override-builder"
}

variable "ecr_force_delete" {
  description = "Allow deleting ECR repo even if it contains images."
  type        = bool
  default     = false
}
