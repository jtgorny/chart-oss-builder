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
  description = "Project/application name used in AWS resource naming."
  type        = string
  default     = "chart-override-builder"
}

variable "environment" {
  description = "Environment label (e.g. dev, stage, prod)."
  type        = string
  default     = "dev"
}

variable "container_port" {
  description = "Container port exposed by the app."
  type        = number
  default     = 3000
}

variable "task_cpu" {
  description = "Fargate task CPU units."
  type        = number
  default     = 512
}

variable "task_memory" {
  description = "Fargate task memory in MiB."
  type        = number
  default     = 1024
}

variable "desired_count" {
  description = "Desired ECS service task count."
  type        = number
  default     = 1
}

variable "health_check_path" {
  description = "ALB target group health check path."
  type        = string
  default     = "/api/health"
}

variable "image_tag" {
  description = "Docker tag deployed by ECS task definition."
  type        = string
  default     = "latest"
}

variable "container_environment" {
  description = "Environment variables passed into the container."
  type        = map(string)
  default     = {}
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC."
  type        = string
  default     = "10.42.0.0/16"
}

variable "public_subnet_cidrs" {
  description = "Two public subnet CIDR blocks."
  type        = list(string)
  default     = ["10.42.1.0/24", "10.42.2.0/24"]

  validation {
    condition     = length(var.public_subnet_cidrs) >= 2
    error_message = "Provide at least two public subnet CIDRs."
  }
}

variable "alb_ingress_cidrs" {
  description = "CIDR blocks allowed to reach the ALB."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "log_retention_days" {
  description = "CloudWatch log retention period."
  type        = number
  default     = 14
}

variable "ecr_force_delete" {
  description = "Allow deleting the ECR repository even if images exist."
  type        = bool
  default     = false
}
