{
  pkgs,
  version,
  versions,
  src,
}:

# The static WebUI (pnpm build:static), as Tsunagu serves it from webui_dir: index.html at the top.
pkgs.stdenv.mkDerivation {
  pname = "moku-webui";
  inherit version src;

  nativeBuildInputs = with pkgs; [
    nodejs_24
    pnpm
    pnpmConfigHook
  ];

  pnpmDeps = pkgs.fetchPnpmDeps {
    pname = "moku";
    inherit version src;
    fetcherVersion = 4;
    hash = versions.frontend.pnpmHash;
  };

  buildPhase = ''
    runHook preBuild
    export HOME=$(mktemp -d)
    pnpm build:static
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    cp -r dist $out
    runHook postInstall
  '';
}
