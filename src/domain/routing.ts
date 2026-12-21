import type { AssignedTeam, DeviceType } from "./models";
import { isClientOs, isWindowsServerOs } from "./normalize";

export interface RoutingResult {
  deviceType: DeviceType;
  team: AssignedTeam;
  notes: string[];
}

const SERVER_OS = /server|linux|ubuntu|red hat|rhel|centos|debian|suse/i;

/**
 * First matching rule wins for AVD/RDS vs OS, as specified.
 * Hostname/OS conflicts are noted; OS still decides the team for those conflicts.
 */
export function routeDevice(hostname: string, operatingSystem: string): RoutingResult {
  const notes: string[] = [];
  const host = hostname.trim();
  const os = operatingSystem.trim();
  const upper = host.toUpperCase();

  const dbOrAppClient = /^(DB-|APP-)/i.test(host) && isClientOs(os);
  const wsServer = /^WS-/i.test(host) && isWindowsServerOs(os);
  if (dbOrAppClient) {
    notes.push("Hostname prefix suggests a server workload (DB-/APP-) but the OS is a client OS; team follows OS. Confirm the asset record.");
  }
  if (wsServer) {
    notes.push("Hostname prefix WS- suggests a workstation but the OS is Windows Server; team follows OS. Confirm the asset record.");
  }

  if (/^(AVD|RDS)/i.test(upper) || upper.startsWith("AVD") || upper.startsWith("RDS")) {
    if (upper.startsWith("AVD") || upper.startsWith("RDS")) {
      return { deviceType: "Virtual Machine", team: "Virtual Machine", notes };
    }
  }

  if (SERVER_OS.test(os)) {
    return { deviceType: "Server", team: "Server", notes };
  }

  if (isClientOs(os)) {
    return { deviceType: "Workstation", team: "Endpoint", notes };
  }

  notes.push("OS not recognised - assign a team manually");
  return { deviceType: "Unknown", team: "Unassigned", notes };
}
