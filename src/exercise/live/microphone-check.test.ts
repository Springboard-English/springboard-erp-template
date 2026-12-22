import { describe, expect, it, vi } from "vitest";

import { checkMicrophone, partNeedsMicrophone } from "./microphone-check";

function refusing(name: string) {
  return { getUserMedia: vi.fn().mockRejectedValue(new DOMException("no", name)) };
}

describe("checkMicrophone", () => {
  it("opens the microphone and lets it go at once", async () => {
    const stop = vi.fn();
    const media = { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }, { stop }] }) };
    expect(await checkMicrophone(media as unknown as MediaDevices)).toBe("ok");
    expect(media.getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it("names a refusal, a missing device and anything else", async () => {
    expect(await checkMicrophone(refusing("NotAllowedError") as unknown as MediaDevices)).toBe("blocked");
    expect(await checkMicrophone(refusing("SecurityError") as unknown as MediaDevices)).toBe("blocked");
    expect(await checkMicrophone(refusing("NotFoundError") as unknown as MediaDevices)).toBe("missing");
    expect(await checkMicrophone(refusing("AbortError") as unknown as MediaDevices)).toBe("failed");
  });

  it("fails without the media API", async () => {
    expect(await checkMicrophone(undefined)).toBe("failed");
  });
});

describe("partNeedsMicrophone", () => {
  it("is true only for a part holding a speaking question", () => {
    expect(partNeedsMicrophone({ questions: [{ type: "essay" }, { type: "speaking" }] })).toBe(true);
    expect(partNeedsMicrophone({ questions: [{ type: "essay" }] })).toBe(false);
    expect(partNeedsMicrophone({ questions: [] })).toBe(false);
  });
});
