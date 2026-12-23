async function request(method, id = "", data) {
  const response = await fetch("/api/prompts/" + id, {
    method,
    headers: { "X-Rupa": "1", "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const message = response.headers
      .get("content-type")
      ?.startsWith("text/plain")
      ? await response.text()
      : "Gagal mengakses prompt. Periksa server Rupa Studio.";
    throw new Error(message);
  }
  if (response.status !== 204) return response.json();
}

export const prompts = {
  list: () => request("GET"),
  create: (data) => request("POST", "", data),
  edit: (id, data) => request("PUT", id, data),
  remove: (id) => request("DELETE", id),
};
