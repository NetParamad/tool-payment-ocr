# 0002: Pluggable OCR Engine with Typhoon as default

## Status

Accepted

## Context

ผู้ใช้ต้องการ Engine ที่เก่งภาษาไทยเป็นหลัก ทางเลือกที่มีอยู่ต่างกันที่ความแม่นยำ ค่าใช้จ่าย และข้อจำกัดด้าน PII: Typhoon OCR เป็น open weights ที่ self-host ได้และเทรนบนเอกสารไทย แต่ให้ผลเป็น markdown ที่ต้องสกัด Field ต่อ ขณะที่ Gemini และ Engine เชิงพาณิชย์อื่นยิง JSON ตาม schema ได้ในครั้งเดียวแต่ต้องส่งภาพออกนอกระบบ

ความแม่นยำของ Engine เปลี่ยนได้ตามเวลาและตามชุดภาพจริงของแต่ละองค์กร การผูก package เข้ากับ Engine เดียวจะทำให้เปลี่ยนภายหลังแพง

Typhoon เปิดให้เรียกผ่าน API ที่เข้ากันได้กับ OpenAI ทั้งแบบ self-host ผ่าน vLLM และแบบ hosted

## Decision

Engine อยู่หลัง seam เดียวที่รับภาพและคืนข้อความหรือ markdown โดย Typhoon OCR เป็นค่าเริ่มต้น และกำหนดที่อยู่ของ Engine ผ่าน base URL ที่เข้ากันได้กับ OpenAI

ค่าเริ่มต้นชี้ไปที่ self-host เพราะ hosted API ของ Typhoon เก็บข้อมูลการใช้งานไปพัฒนาโมเดล ซึ่งใช้กับภาพสลิปจริงไม่ได้

## Consequences

- Package เป็น HTTP client ที่ไม่ผูกกับภาษา Python หรือ vLLM ของ Engine
- การเพิ่ม Engine ใหม่ทำได้โดยไม่แตะตรรกะการสกัด Field หรือตรรกะรวมผล
- ต้องมีชั้นสกัด Field จาก markdown แยกต่างหาก เพราะ Typhoon ไม่คืน JSON ตาม schema
- ต้องมี contract test ของ Engine adapter เพื่อให้ adapter ใหม่พิสูจน์ตัวเองได้ด้วยชุดทดสอบเดียวกัน
- การเลือก Engine ที่แม่นที่สุดต้องวัดจาก fixture corpus จริง ไม่ใช่จากความรู้สึก
