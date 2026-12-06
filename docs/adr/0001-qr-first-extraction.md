# 0001: QR-first extraction

## Status

Accepted — revised after primary-source research

## Context

สลิปโอนเงินไทยส่วนใหญ่มี QR แต่ QR นั้นไม่ใช่ payment QR ตามมาตรฐาน EMVCo tag 29/30 อย่างที่เข้าใจกันทั่วไป มันคือ **Slip Verify mini-QR**: envelope ที่มี tag `00` เป็น TLV ซ้อนซึ่งเก็บเพียง API type marker, รหัสธนาคารผู้ส่ง (BOT 3 หลัก) และ `transRef` เท่านั้น พร้อม tag `51` country และ tag `91` CRC-16/CCITT-FALSE

สิ่งที่ QR ไม่มี: จำนวนเงิน, เวลา, ชื่อผู้โอน, ชื่อผู้รับ, ช่องทาง, ค่าธรรมเนียม ทั้งหมดนี้มีเฉพาะในข้อความที่พิมพ์บนสลิป หรือได้จาก bank Open API

สองทางเลือกที่ครอบคลุม Field ทั้งหมดจึงเป็นการ OCR ข้อความ หรือเรียก bank API ซึ่งอยู่นอกขอบเขตของ package นี้

## Decision

สกัด Field จาก QR Payload เป็นเส้นทางหลักสำหรับ Field ที่ QR มีจริง คือ Issuer และ Ref No และใช้ Engine อ่านข้อความสำหรับ Field ที่เหลือ

เมื่อทั้งสองเส้นทางให้ค่าเดียวกัน ให้ QR ชนะและเพิ่ม Confidence ส่วน Field ที่มีเฉพาะ Engine ให้ Confidence ต่ำกว่า และบันทึก Warning เมื่อค่าจากสองเส้นทางไม่ตรงกัน

CRC ของ QR ถูกตรวจและรายงานเป็น Warning แต่ไม่ถือเป็นการยืนยันความถูกต้อง เพราะ CRC ไม่ใช่ signature ใครก็สร้าง payload ที่ผ่าน CRC ได้

## Consequences

- Slip Reading จาก QR เพียงอย่างเดียวจะไม่มีจำนวนเงินและเวลา และต้องมี Needs Review จนกว่า Engine หรือผู้ใช้จะเติมให้
- Fingerprint อ้างอิง Issuer + Ref No ซึ่งทนการ encode ภาพซ้ำ ไม่ใช่ยอดเงินหรือเวลา
- ต้องมี QR decoder และ TLV parser ในตัว package
- Field ที่มีเฉพาะข้อความบนสลิปต้องพึ่ง Engine เสมอ QR ไม่สามารถทดแทนได้
- การยืนยันว่าการโอนเกิดขึ้นจริงต้องใช้ bank API ซึ่งอยู่นอกขอบเขต การอ่านสลิปไม่ใช่การยืนยันธุรกรรม
