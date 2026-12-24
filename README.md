# LumaStage UE5
Independent Windows UE5 migration branch, preserving LumaStage 1.3.0 functionality. Source alpha: Unreal C++ backend preparation and frontend/bridge tests are available, but no Unreal Windows executable or hardware ray-tracing runtime has been verified yet.

- [Chinese project details](README-UE5.md)
- [GitHub Actions setup and build architecture](ci/README.md)
- [GPU and feature acceptance criteria](ACCEPTANCE.md)

The free public standard runner runs frontend/contract CI. The UE5 Win64 workflow is manual-only and requires a licensed, isolated Windows runner with installed UE5.8+ and MSVC/SDK. Artifact upload is opt-in; no paid runner is provisioned. Do not deploy a permanent sensitive self-hosted machine to a public repository.

Third-party licenses and source notices are preserved in frontend/licenses, frontend/docs and Unreal/Plugins/glTFRuntime/LICENSE.
