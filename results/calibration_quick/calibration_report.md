# Đo Elo của AI bằng Stockfish

- Engine mốc: Stockfish 19, 0.1s/nước, 1 luồng
- Model: pretrained_lichess.pt (sha256 1f5a28b2323e)
- Tổng số ván: 58; số khai cuộc: 30; hòa do chạm 300 ply: 1

## Kết quả theo mức độ

| Mức | Simulations | Elo | KTC 95% | Ván | Thắng-Hòa-Thua | Điểm | Giây/nước | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| Easy | 10 | 1102 | 952 … 1290 | 6 | 1-4-1 | 50% | 0.02 | dưới 30 ván, khoảng tin cậy quá rộng |
| Medium | 40 | 1220 | 1065 … 1365 | 8 | 2-5-1 | 56% | 0.07 | dưới 30 ván, khoảng tin cậy quá rộng |
| Hard | 100 | 1183 | 1063 … 1293 | 8 | 1-6-1 | 50% | 0.18 | dưới 30 ván |
| Very hard | 200 | 1150 | 1001 … 1323 | 6 | 1-5-0 | 58% | 0.37 | dưới 30 ván, khoảng tin cậy quá rộng |

## Đối thủ dùng để đo

| Đối thủ | Elo | KTC 95% |
|---|---|---|
| SF-mix75 | 396 | 250 … 506 |
| Random | 404 | 197 … 643 |
| SF-mix50 | 1046 | 875 … 1186 |
| SF-1320 | 1320 | mốc cố định |
| SF-mix10 | 1371 | 1156 … 1608 |
| SF-mix15 | 1416 | 1167 … 1694 |
| SF-mix5 | 1456 | 1336 … 1592 |
| SF-mix25 | 1467 | 1210 … 1839 |
| SF-1500 | 1500 | mốc cố định |
| SF-1700 | 1700 | mốc cố định |

## Đối đầu trực tiếp (theo mức AI)

| Mức | Đối thủ | Thắng-Hòa-Thua |
|---|---|---|
| Easy | AI-L2 | 0-1-1 |
| Easy | SF-mix50 | 1-3-0 |
| Medium | AI-L1 | 1-1-0 |
| Medium | AI-L3 | 0-2-0 |
| Medium | SF-mix10 | 0-1-1 |
| Medium | SF-mix50 | 1-1-0 |
| Hard | AI-L2 | 0-2-0 |
| Hard | AI-L4 | 0-2-0 |
| Hard | SF-1320 | 0-1-1 |
| Hard | SF-mix50 | 1-1-0 |
| Very hard | AI-L3 | 0-2-0 |
| Very hard | SF-mix50 | 1-3-0 |

## Giới hạn của phép đo (nên nêu trong báo cáo)

- UCI_Elo của Stockfish được hiệu chuẩn theo thang CCRL 40/4 (xếp hạng engine) ở thời gian suy nghĩ dài hơn nhiều so với phép đo này. Con số trên là Elo *tương đối theo thang đó*, không tương đương Elo FIDE, Lichess hay Elo người chơi trên web.
- Elo dưới 1320 được suy ra gián tiếp qua các đối thủ bậc thang nên sai số lớn hơn.
- KTC 95% chỉ phản ánh sai số lấy mẫu của các ván, không gồm sai số của mốc Stockfish.
- Mô hình Elo giả định sức mạnh có tính bắc cầu; engine yếu có thể không đúng hoàn toàn.
