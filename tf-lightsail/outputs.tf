output "aws_region" {
  description = "AWS region used for deployment."
  value       = var.aws_region
}

output "ecr_repository_name" {
  description = "ECR repository name."
  value       = aws_ecr_repository.app.name
}

output "ecr_repository_url" {
  description = "ECR repository URL."
  value       = aws_ecr_repository.app.repository_url
}

output "lightsail_service_name" {
  description = "Lightsail container service name."
  value       = aws_lightsail_container_service.app.name
}

output "lightsail_service_url" {
  description = "Public URL of the Lightsail service endpoint."
  value       = aws_lightsail_container_service.app.url
}

output "deployment_version" {
  description = "Current deployment version number."
  value       = aws_lightsail_container_service_deployment_version.app.version
}

output "push_image_commands" {
  description = "Commands to build and push image to ECR."
  value       = <<-EOT
    aws ecr get-login-password --region ${var.aws_region} | docker login --username AWS --password-stdin ${aws_ecr_repository.app.repository_url}
    docker build -t ${aws_ecr_repository.app.repository_url}:${var.image_tag} .
    docker push ${aws_ecr_repository.app.repository_url}:${var.image_tag}
  EOT
}
