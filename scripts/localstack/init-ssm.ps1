$Endpoint = if ($env:AWS_ENDPOINT_URL) { $env:AWS_ENDPOINT_URL } else { "http://localhost:4566" }
$Prefix = "/twiggy-genie/local"

$DbUrl = if ($env:DATABASE_URL) { $env:DATABASE_URL } else { "postgresql://user:password@localhost:5432/neondb?sslmode=verify-full" }
$JwtSecret = if ($env:JWT_SECRET) { $env:JWT_SECRET } else { "replace-with-local-jwt-secret" }
$GroqKey = if ($env:GROQ_API_KEY) { $env:GROQ_API_KEY } else { "replace-with-local-groq-key" }

aws ssm put-parameter --endpoint-url $Endpoint --name "$Prefix/DATABASE_URL" --type "SecureString" --value $DbUrl --overwrite
aws ssm put-parameter --endpoint-url $Endpoint --name "$Prefix/JWT_SECRET" --type "SecureString" --value $JwtSecret --overwrite
aws ssm put-parameter --endpoint-url $Endpoint --name "$Prefix/GROQ_API_KEY" --type "SecureString" --value $GroqKey --overwrite

Write-Host "Seeded LocalStack SSM SecureString parameters under $Prefix"
