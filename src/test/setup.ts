import "@testing-library/jest-dom/vitest";

if (typeof Blob !== "undefined" && typeof Blob.prototype.arrayBuffer !== "function") {
  Blob.prototype.arrayBuffer = async function arrayBuffer() {
    return new Uint8Array(await new Response(this).arrayBuffer()).buffer;
  };
}
