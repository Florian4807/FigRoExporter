// Public plugins cannot depend on figma.fileKey. Store a stable, non-secret
// namespace on the document rather than matching screens by their display name.
export function sourceDocumentId(fork = false): string {
  let id = figma.root.getPluginData('figroDocumentId');
  if (!id || !/^[\w-]{1,160}$/.test(id) || fork) {
    id =
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2) +
      Math.random().toString(36).slice(2);
    figma.root.setPluginData('figroDocumentId', id);
  }
  return id;
}
