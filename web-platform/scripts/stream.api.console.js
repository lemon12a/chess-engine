/**
 * Test API livestream (/api/streams) - dán cả file vào DevTools Console.
 *
 * Điều kiện: đang mở localhost:3000 và ĐÃ đăng nhập (kể cả tài khoản khách).
 * Script tự dọn phòng ở đầu và cuối, in bảng PASS/FAIL ở cuối.
 */
(async () => {
  const BASE = "/api/streams";

  // ---------- Hàm hỗ trợ ----------
  const call = async (url, opts) => {
    const r = await fetch(url, opts);
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const post = (url, body, opts = {}) =>
    call(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...opts,
    });
  const list = async () => (await call(BASE)).body?.streams ?? [];
  const cleanup = async () => {
    for (const s of await list()) await post(`${BASE}/${s.id}/end`);
  };

  const results = [];
  const check = (name, ok, detail = "") => {
    results.push({ ca: name, kq: ok ? "PASS" : "FAIL", chi_tiet: detail });
  };
  const expectStatus = (name, res, status) =>
    check(
      name,
      res.status === status,
      `mong ${status}, nhận ${res.status}${res.body?.error ? " - " + res.body.error.message : ""}`,
    );

  try {
    await cleanup();

    // ---------- 1. Luồng chính ----------
    const created = await post(BASE, { title: "Phòng thử", delayMs: 10000, rated: false });
    expectStatus("1.1 Tạo phòng", created, 200);
    const id = created.body?.id;
    check("1.2 Trả về id", typeof id === "string" && id.length > 0, String(id));

    const live = await list();
    const room = live.find((s) => s.id === id);
    check("1.3 Có trong danh sách", !!room);
    check(
      "1.4 Lưu đúng title/delayMs/rated",
      room?.title === "Phòng thử" && room?.delayMs === 10000 && room?.rated === false,
      JSON.stringify({ title: room?.title, delayMs: room?.delayMs, rated: room?.rated }),
    );
    check("1.5 Có thông tin host", !!room?.host?.id && !!room?.host?.name, JSON.stringify(room?.host));

    // ---------- 2. Mỗi người chỉ một phòng ----------
    const dup = await post(BASE, { title: "Phòng thử 2" });
    expectStatus("2.1 Tạo lần 2 bị chặn", dup, 409);
    check("2.2 409 kèm streamId đúng", dup.body?.error?.streamId === id, String(dup.body?.error?.streamId));

    // ---------- 3. Đóng phòng ----------
    expectStatus("3.1 Đóng phòng", await post(`${BASE}/${id}/end`), 200);
    check("3.2 Danh sách trống sau khi đóng", (await list()).length === 0);
    expectStatus(
      "3.3 Đóng phòng không tồn tại",
      await post(`${BASE}/00000000-0000-0000-0000-000000000000/end`),
      404,
    );

    // ---------- 4. Dữ liệu sai (mong đợi 400) ----------
    const bad = [
      ["4.1 delayMs 7000", { title: "Thử", delayMs: 7000 }],
      ["4.2 delayMs âm", { title: "Thử", delayMs: -5000 }],
      ["4.3 delayMs dạng chuỗi", { title: "Thử", delayMs: "5000" }],
      ["4.4 thiếu title", { delayMs: 5000 }],
      ["4.5 title rỗng", { title: "   ", delayMs: 5000 }],
      ["4.6 title quá dài", { title: "x".repeat(500), delayMs: 5000 }],
      ["4.7 rated sai kiểu", { title: "Thử", rated: "yes" }],
      ["4.8 body rỗng", undefined],
    ];
    for (const [name, body] of bad) {
      expectStatus(name, await post(BASE, body), 400);
      await cleanup(); // phòng nào lỡ được tạo sẽ bị đóng, tránh 409 nhầm ở ca sau
    }

    // ---------- 5. Giá trị hợp lệ ----------
    for (const d of [5000, 10000, 20000]) {
      const r = await post(BASE, { title: `Thử ${d}`, delayMs: d, rated: false });
      expectStatus(`5.x delayMs ${d}`, r, 200);
      await cleanup();
    }
    const dflt = await post(BASE, { title: "Mặc định" });
    expectStatus("5.4 Không gửi delayMs/rated", dflt, 200);
    const dfltRoom = (await list()).find((s) => s.id === dflt.body?.id);
    check(
      "5.5 Mặc định delayMs 10000, rated false",
      dfltRoom?.delayMs === 10000 && dfltRoom?.rated === false,
      JSON.stringify({ delayMs: dfltRoom?.delayMs, rated: dfltRoom?.rated }),
    );
    await cleanup();

    // ---------- 6. Chưa đăng nhập ----------
    expectStatus(
      "6.1 Tạo phòng không cookie",
      await post(BASE, { title: "Thử", delayMs: 5000 }, { credentials: "omit" }),
      401,
    );
    expectStatus("6.2 Xem danh sách không cookie (công khai)", await call(BASE, { credentials: "omit" }), 200);
  } finally {
    await cleanup();
    check("7. Không còn phòng sót", (await list()).length === 0);
  }

  // ---------- Kết quả ----------
  console.table(results);
  const failed = results.filter((r) => r.kq === "FAIL");
  console.log(
    failed.length === 0
      ? `TẤT CẢ ${results.length} CA ĐỀU PASS`
      : `${failed.length}/${results.length} CA FAIL: ${failed.map((f) => f.ca).join(", ")}`,
  );
})();