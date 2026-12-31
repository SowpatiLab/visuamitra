let session = {
  file: null,
  fileName: "",
  header: [],
  lociIndex: []
};

export function setReadWiseSession(next) {
  session = next;
}

export function getReadWiseSession() {
  return session;
}

export function clearReadWiseSession() {
  session = { file: null, fileName: "", header: [], lociIndex: [] };
}

