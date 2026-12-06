# 0003: Share QR parsing with tool-promptpay

## Status

Accepted

## Context

`tool-promptpay` เป็น package ที่ดูแล TLV, CRC-16/CCITT-FALSE, การสร้าง PromptPay QR และการอ่าน payment QR อยู่แล้ว และเป็น zero-dependency, TypeScript, รองรับทั้ง ESM และ CJS

งานของ package นี้ต้องอ่าน QR สองชนิดที่ต่างกัน: payment QR (tag 29/30) และ Slip Verify mini-QR (tag 00 ซ้อน + `91` CRC) การเขียน TLV parser และ CRC เองซ้ำจะทำให้สอง package ตีความ payload เดียวกันต่างกันได้ และจะ drift เมื่อมาตรฐานเปลี่ยน

## Decision

ใช้ `tool-promptpay` เป็น dependency และเป็นแหล่งเดียวของ TLV, CRC และการอ่าน payment QR

Slip Verify mini-QR ยังเป็นของ package นี้ เพราะอยู่นอก EMVCo และ `tool-promptpay` รายงานว่าผิดรูปแบบอย่างถูกต้อง

เรียกใช้ข้าม package ได้สองทาง: ส่ง QR payload ที่ `generate` สร้างออกมาเป็น string, หรือส่ง object ที่ `parse` คืนกลับมา (อ่านค่า `raw`)

## Consequences

- Package นี้ไม่ zero-dependency อีกต่อไป แต่ dependency ที่เพิ่มมาไม่มี dependency ของตัวเอง
- TLV และ CRC ไม่มีทางตีความไม่ตรงกันระหว่างสอง package
- ถ้า `tool-promptpay` เปลี่ยน API breaking release จะกระทบ package นี้ ต้อง pin ช่วงเวอร์ชัน
- การอ่าน slip จาก QR ทำได้โดยไม่ต้องมีรูปและไม่ต้องมี Engine ซึ่งเปิดทางให้ผู้เรียกที่สแกน QR เองแล้วส่ง payload มาตรวจกับข้อความที่ OCR ได้
