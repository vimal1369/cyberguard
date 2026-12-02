import { describe, expect, it } from "vitest";
import { routeDevice } from "./routing";

describe("device routing", () => {
  it("AT-04 Windows 11 workstation -> Endpoint", () => {
    expect(routeDevice("WS-01", "Windows 11")).toMatchObject({
      deviceType: "Workstation",
      team: "Endpoint",
    });
  });

  it("AT-05 Ubuntu server -> Server", () => {
    expect(routeDevice("APP-01", "Ubuntu 22.04")).toMatchObject({
      deviceType: "Server",
      team: "Server",
    });
  });

  it("AT-06 AVD/RDS prefix -> Virtual Machine even on Windows 11", () => {
    expect(routeDevice("AVD-POOL-01", "Windows 11")).toMatchObject({
      deviceType: "Virtual Machine",
      team: "Virtual Machine",
    });
    expect(routeDevice("RDS-GW-01", "Windows 11").team).toBe("Virtual Machine");
  });

  it("AT-07 unknown OS/hostname -> Unassigned", () => {
    expect(routeDevice("ODD-01", "FreeBSD")).toMatchObject({
      deviceType: "Unknown",
      team: "Unassigned",
    });
  });

  it("notes DB-/APP- on client OS but still follows OS", () => {
    const r = routeDevice("DB-FINANCE", "Windows 11");
    expect(r.team).toBe("Endpoint");
    expect(r.notes[0]).toMatch(/DB-\/APP-/);
  });

  it("notes WS- on Windows Server but OS decides Server team", () => {
    const r = routeDevice("WS-BUILD", "Windows Server 2022");
    expect(r.team).toBe("Server");
    expect(r.notes[0]).toMatch(/WS-/);
  });
});
