# Đo Elo của AI bằng Stockfish

- Engine mốc: Stockfish 19, 0.1s/nước, 1 luồng
- Model: pretrained_lichess.pt (sha256 1f5a28b2323e)
- Tổng số ván: 660; số khai cuộc: 30; hòa do chạm 300 ply: 16

## Kết quả theo mức độ

| Mức | Simulations | Elo | KTC 95% | Ván | Thắng-Hòa-Thua | Điểm | Giây/nước | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| Easy | 10 | 749 | 584 … 888 | 80 | 15-53-12 | 52% | 0.01 | khoảng tin cậy quá rộng |
| Medium | 40 | 910 | 751 … 1059 | 100 | 23-54-23 | 50% | 0.06 | khoảng tin cậy quá rộng |
| Hard | 100 | 1002 | 853 … 1148 | 100 | 30-49-21 | 55% | 0.15 | đạt |
| Very hard | 200 | 1134 | 985 … 1269 | 80 | 28-30-22 | 54% | 0.30 | đạt |

## Đối thủ dùng để đo

| Đối thủ | Elo | KTC 95% |
|---|---|---|
| Random | 19 | -243 … 241 |
| SF-mix75 | 374 | 139 … 561 |
| SF-mix50 | 671 | 502 … 812 |
| SF-mix25 | 938 | 783 … 1085 |
| SF-mix15 | 1170 | 1032 … 1286 |
| SF-mix10 | 1303 | 1237 … 1366 |
| SF-1320 | 1320 | mốc cố định |
| SF-mix5 | 1438 | 1387 … 1504 |
| SF-1500 | 1500 | mốc cố định |
| SF-1700 | 1700 | mốc cố định |

## Đối đầu trực tiếp (theo mức AI)

| Mức | Đối thủ | Thắng-Hòa-Thua |
|---|---|---|
| Easy | AI-L2 | 0-14-6 |
| Easy | SF-mix25 | 0-1-1 |
| Easy | SF-mix50 | 15-38-5 |
| Medium | AI-L1 | 6-14-0 |
| Medium | AI-L3 | 1-11-8 |
| Medium | SF-mix25 | 14-29-15 |
| Medium | SF-mix50 | 2-0-0 |
| Hard | AI-L2 | 8-11-1 |
| Hard | AI-L4 | 1-9-10 |
| Hard | SF-mix25 | 21-29-10 |
| Very hard | AI-L3 | 10-9-1 |
| Very hard | SF-mix15 | 13-18-21 |
| Very hard | SF-mix25 | 5-3-0 |

## Giới hạn của phép đo (nên nêu trong báo cáo)

- UCI_Elo của Stockfish được hiệu chuẩn theo thang CCRL 40/4 (xếp hạng engine) ở thời gian suy nghĩ dài hơn nhiều so với phép đo này. Con số trên là Elo *tương đối theo thang đó*, không tương đương Elo FIDE, Lichess hay Elo người chơi trên web.
- Elo dưới 1320 được suy ra gián tiếp qua các đối thủ bậc thang nên sai số lớn hơn.
- KTC 95% chỉ phản ánh sai số lấy mẫu của các ván, không gồm sai số của mốc Stockfish.
- Mô hình Elo giả định sức mạnh có tính bắc cầu; engine yếu có thể không đúng hoàn toàn.
