self:
{ config, lib, pkgs, ... }:
let
  cfg = config.programs.moku;
in
{
  options.programs.moku = {
    enable = lib.mkEnableOption "Moku";
    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.moku;
      defaultText = lib.literalExpression "moku.packages.\${system}.moku";
      description = "The Moku package to install.";
    };
    openFirewall = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Let paired devices on the network reach sync (TCP 6008) and find this one nearby (mDNS, UDP 5353).";
    };
  };

  config = lib.mkIf cfg.enable {
    environment.systemPackages = [ cfg.package ];
    networking.firewall = lib.mkIf cfg.openFirewall {
      allowedTCPPorts = [ 6008 ];
      allowedUDPPorts = [ 5353 ];
    };
    # Tsunagu reads this to know sync isn't blocked.
    environment.etc."moku/sync-firewall" = lib.mkIf cfg.openFirewall { text = "6008\n"; };
  };
}
