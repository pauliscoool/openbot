# Build the in-VM guest image used by DockerProvider.
Set-Location $PSScriptRoot\..
docker build -t openbot-guest:local -f infrastructure/vm-images/openbot-guest/Dockerfile .
