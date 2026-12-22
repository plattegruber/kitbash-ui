import { isoFloor, isoLabel, type Status } from "@/core";
import { IsoScene } from "@/react";
import { isoCourier, isoVault } from "./vault";

export function VaultScene({ status = "running" }: { status?: Status }) {
  return (
    <IsoScene
      extent={[4.5, 4, 1.5]}
      unit={40}
      label="A secrets vault with its lamp, and a courier pod driving round it"
      parts={[
        isoFloor({ size: [4.5, 4] }),
        isoVault({ at: [1.2, 1, 0], status, key: "vault" }),
        isoCourier({
          route: [
            [0.5, 0.5, 0],
            [3.9, 0.5, 0],
            [3.9, 3.4, 0],
            [0.5, 3.4, 0],
          ],
          status,
          period: 6,
          key: "pod",
        }),
        isoLabel({ at: [1.8, 1.6, 1], title: "Vault", detail: "3 secrets", status }),
      ]}
    />
  );
}
