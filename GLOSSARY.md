# Slip OCR

Package ที่อ่านสลิปโอนเงินไทยจากภาพ แล้วคืนค่าที่สกัดได้พร้อมสัญญาณความไม่น่าเชื่อถือ ให้ระบบอื่นนำไปใช้ต่อ

## Language

**Slip**:
หลักฐานการโอนเงินที่ธนาคารหรือแอปออกให้ มี QR และ/หรือข้อความที่ระบุผู้โอน ผู้รับ จำนวนเงิน และเวลา
_Avoid_: Receipt, transaction, transfer record

**Slip Reading**:
ผลลัพธ์หนึ่งครั้งของการอ่านสลิป ประกอบด้วย Field, Confidence, Warning และ Fingerprint ไม่ใช่ตัว Slip เอง
_Avoid_: Result, response, output, slip data

**Field**:
ค่าหนึ่งค่าที่สกัดได้จาก Slip เช่น จำนวนเงิน เวลาที่โอน เลขที่อ้างอิง
_Avoid_: Attribute, property, column

**Confidence**:
ระดับความเชื่อมั่นของ Slip Reading ต่อ Field หนึ่งค่า มีค่า 0–1 และไม่ใช่ความน่าจะเป็นว่า Slip ปลอม
_Avoid_: Score, accuracy, certainty

**Warning**:
สัญญาณที่ตรวจพบแล้วบ่งชี้ว่าผลอ่านอาจไม่ถูกต้องหรือ Slip อาจผิดปกติ ยังไม่ใช่ข้อสรุป
_Avoid_: Error, failure, forgery flag

**Needs Review**:
สถานะของ Slip Reading ที่ไม่ควรถูกเชื่อถือโดยอัตโนมัติ และต้องให้คนตรวจ
_Avoid_: Failed, rejected, invalid

**Fingerprint**:
ค่าคงที่ที่คำนวณจากเนื้อหาของ Slip ใช้ระบุว่า Slip สองภาพเป็นใบเดียวกันสำหรับการ dedupe
_Avoid_: Hash, id, checksum

**Issuer**:
ธนาคารหรือแอปที่ออก Slip
_Avoid_: Bank, provider, source

**QR Payload**:
ข้อมูล TLV ที่ฝังอยู่ใน QR บน Slip ตามรูปแบบ Slip Verify ของธนาคารไทย เก็บรหัสธนาคารผู้ส่งและ Ref No เท่านั้น
_Avoid_: QR data, barcode, qr string, payment QR

**Slip Verify QR**:
QR ที่พิมพ์บน Slip ทำหน้าที่เป็นกุญแจให้ bank API ค้นธุรกรรม ไม่ใช่ QR สำหรับจ่ายเงิน
_Avoid_: Slip QR, verify code

**PromptPay QR**:
QR สำหรับจ่ายเงินตามมาตรฐาน EMVCo tag 29/30 มีจำนวนเงินและผู้รับ แต่ไม่ใช่หลักฐานว่ามีการโอนเกิดขึ้น
_Avoid_: Payment QR, transfer QR, QR code

**Engine**:
ตัวที่อ่านข้อความออกจากภาพสลิป
_Avoid_: OCR, model, provider
