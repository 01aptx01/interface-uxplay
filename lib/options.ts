export type OptionType =
  | 'text'
  | 'number'
  | 'check'
  | 'optional'
  | 'optional-password'
  | 'optional-select'
  | 'select'
  | 'debug-select'
  | 'delay-input'
  | 'port'
  | 'dump'
  | 'textarea'
  | 'multi';

export type OptionDefinition = {
  id?: string;
  flag: string;
  label: string;
  type: OptionType;
  placeholder?: string;
  hint?: string;
  value?: string;
  min?: string;
  max?: string;
  step?: string;
  options?: readonly (readonly [string, string])[];
};

export type OptionGroup = {
  id: string;
  title: string;
  fields: readonly OptionDefinition[];
};

export const optionGroups: readonly OptionGroup[] = [
  {
    id: 'connection',
    title: 'ชื่อและการเชื่อมต่อ',
    fields: [
      { flag: '-n', label: 'ชื่อที่แสดงบน iPhone', type: 'text', value: 'UxPlay' },
      { flag: '-nh', label: 'ไม่เติมชื่อเครื่อง Mac ต่อท้ายชื่อ AirPlay', type: 'check' },
      { flag: '-p', label: 'พอร์ต AirPlay', type: 'port', hint: 'ปกติไม่ต้องเปลี่ยนพอร์ต' },
      { flag: '-p2p', label: 'เชื่อมต่อแบบ peer-to-peer ของ Apple', type: 'check', hint: 'macOS เท่านั้น; ใช้ PIN ครั้งเดียว' },
      { flag: '-pin', label: 'กำหนด PIN เพื่อเชื่อมต่อ', type: 'optional', hint: 'เว้นว่างเพื่อสุ่ม PIN' },
      { flag: '-pw', label: 'ต้องใส่รหัสก่อนเชื่อมต่อ', type: 'optional-password', hint: 'ถ้าเว้นว่างจะถาม PIN ใหม่ทุกครั้ง; ไม่บันทึกรหัสผ่าน' },
      { flag: '-reg', label: 'จดจำการจับคู่ที่อนุญาต', type: 'optional', hint: 'ไม่ใส่ชื่อไฟล์เพื่อใช้ค่าเริ่มต้น' },
      { flag: '-restrict', label: 'จำกัดอุปกรณ์ตามรายการอนุญาต', type: 'check', hint: 'อุปกรณ์ต้องถูกเพิ่มด้วย -allow ก่อน' },
      { flag: '-allow', label: 'รหัสอุปกรณ์ที่อนุญาต', type: 'multi', hint: 'ใส่ Device ID คั่นด้วยจุลภาค' },
      { flag: '-block', label: 'รหัสอุปกรณ์ที่บล็อก', type: 'multi', hint: 'ใส่ Device ID คั่นด้วยจุลภาค' },
      { flag: '-m', label: 'กำหนด MAC/Device ID ของ UxPlay', type: 'optional', hint: 'เว้นว่างเพื่อสุ่ม; ใช้เมื่อเปิดหลายตัวพร้อมกัน' },
    ],
  },
  {
    id: 'video',
    title: 'ภาพและประสิทธิภาพ',
    fields: [
      { flag: '-s', label: 'ความละเอียดและรีเฟรชเรตที่ขอ', type: 'text', placeholder: '1920x1080@60', hint: 'เช่น 1920x1080@60 หรือ 3840x2160@60; เป็นคำขอไปยังอุปกรณ์ต้นทาง' },
      { flag: '-h265', label: 'เปิดรับ H.265 / 4K', type: 'check' },
      { flag: '-fps', label: 'เฟรมเรตสูงสุดที่ขอ', type: 'select', options: [['', 'ค่าเริ่มต้น 30'], ['30', '30 fps'], ['60', '60 fps']] },
      { flag: '-vsync', label: 'ซิงก์เวลาเสียง/ภาพ', type: 'select', options: [['', 'เปิด (ค่าเริ่มต้น)'], ['no', 'ปิด'], ['delay', 'กำหนดดีเลย์เสียง (ms)']] },
      { id: 'vsync-delay', flag: '-vsync', label: 'ดีเลย์เสียง (ms)', type: 'delay-input', placeholder: 'เช่น 20.5 หรือ -100', hint: 'ใช้เมื่อเลือกกำหนดดีเลย์' },
      { flag: '-o', label: 'โหมด overscan', type: 'check', hint: 'ปกติไม่ต้องเปิด' },
      { flag: '-fs', label: 'เต็มจอ', type: 'check', hint: 'ขึ้นกับ video sink; ตัวเลือกนี้ไม่รองรับบน macOS โดยตรง' },
      { flag: '-avdec', label: 'บังคับใช้ตัวถอดรหัสซอฟต์แวร์ H.264', type: 'check', hint: 'ลองใช้เมื่อภาพถอดรหัสผิดพลาด' },
      { flag: '-vp', label: 'ตัวแยกสตรีม H.264', type: 'text', placeholder: 'ค่าเริ่มต้น h264parse' },
      { flag: '-vd', label: 'ตัวถอดรหัสวิดีโอ', type: 'text', placeholder: 'decodebin, vtdec, avdec_h264…' },
      { flag: '-vc', label: 'ตัวแปลงวิดีโอ', type: 'text', placeholder: 'ค่าเริ่มต้น videoconvert' },
      { flag: '-vs', label: 'ตัวแสดงภาพ (video sink)', type: 'text', placeholder: 'autovideosink, osxvideosink, glimagesink หรือ 0' },
      { flag: '-srgb', label: 'ช่วงสี', type: 'select', options: [['', 'ค่าเริ่มต้น'], ['yes', 'เต็มช่วง 0–255'], ['no', 'จำกัดช่วง 16–235']] },
      { flag: '-f', label: 'พลิกภาพ', type: 'select', options: [['', 'ไม่พลิก'], ['H', 'แนวนอน'], ['V', 'แนวตั้ง'], ['I', 'กลับหัว 180°']] },
      { flag: '-r', label: 'หมุนภาพ', type: 'select', options: [['', 'ไม่หมุน'], ['R', 'ขวา 90°'], ['L', 'ซ้าย 90°']] },
      { flag: '-v4l2', label: 'ใช้ Video4Linux2', type: 'check', hint: 'Linux เท่านั้น' },
      { flag: '-bt709', label: 'แก้สี BT.709', type: 'check', hint: 'ใช้เฉพาะบางรุ่น Raspberry Pi' },
    ],
  },
  {
    id: 'audio',
    title: 'เสียง',
    fields: [
      { flag: '-as', label: 'ตัวเล่นเสียง (audio sink)', type: 'text', placeholder: 'autoaudiosink, osxaudiosink หรือ 0' },
      { flag: '-al', label: 'ค่าหน่วงเสียง (วินาที)', type: 'number', placeholder: '0.25', hint: 'ค่าเริ่มต้น 0.25' },
      { flag: '-async', label: 'ซิงก์เสียงกับวิดีโอปลายทาง (โหมดเสียงอย่างเดียว)', type: 'select', options: [['', 'ค่าเริ่มต้น: ไม่ซิงก์'], ['no', 'ปิดซิงก์'], ['flag', 'เปิดซิงก์']] },
      { flag: '-db', label: 'ช่วงปรับระดับเสียง (dB)', type: 'text', placeholder: '-30:0', hint: 'รูปแบบค่าต่ำสุด:สูงสุด เช่น -50:10' },
      { flag: '-taper', label: 'ปรับสเกลระดับเสียงแบบ tapered', type: 'check' },
      { flag: '-vol', label: 'ระดับเสียงเริ่มต้นของสตรีม', type: 'number', value: '1', min: '0', max: '1', step: '0.01', hint: 'ตั้งระดับเสียงเริ่มต้นให้เครื่องที่แชร์; ต้องหยุด UxPlay ก่อนเปลี่ยน และระหว่างเล่นปรับจากอุปกรณ์ต้นทางได้' },
      { flag: '-ca', label: 'แสดงหรือบันทึกภาพปกเพลง', type: 'optional', hint: 'เลือกโดยไม่ใส่ชื่อไฟล์เพื่อแสดงปก' },
      { flag: '-md', label: 'บันทึกข้อมูลเพลงลงไฟล์', type: 'text', placeholder: 'ชื่อไฟล์' },
      { flag: '-artp', label: 'ส่งเสียงออกทาง GStreamer pipeline', type: 'textarea', hint: 'ค่าขั้นสูง; ใส่ pipeline ต่อจาก rtpL16pay' },
    ],
  },
  {
    id: 'hls',
    title: 'YouTube / HLS',
    fields: [
      { flag: '-hls', label: 'รองรับ YouTube HLS', type: 'select', options: [['', 'ปิด'], ['2', 'เปิด — player v2'], ['3', 'เปิด — player v3']] },
      { flag: '-lang', label: 'ภาษาของเสียง YouTube', type: 'text', placeholder: 'th:en-US:en', hint: 'เรียงลำดับภาษาที่ต้องการ คั่นด้วย :' },
      { flag: '-slang', label: 'ภาษาคำบรรยาย YouTube', type: 'text', placeholder: 'th:en', hint: 'ถ้าระบุ จะใช้แทนรายการภาษาเสียง' },
      { flag: '-custom', label: 'จำกัด HLS ตาม codec/profile', type: 'textarea', hint: 'ใส่ profile string ตามรูปแบบ UxPlay; ว่างเพื่อไม่จำกัด' },
      { flag: '-rpi', label: 'โปรไฟล์ Raspberry Pi', type: 'text', placeholder: 'รหัสรุ่น', hint: 'ดูรหัสรุ่นได้ด้วยคำสั่ง uxplay -rpi' },
    ],
  },
  {
    id: 'behavior',
    title: 'พฤติกรรมและการเข้าถึง',
    fields: [
      { flag: '-scrsv', label: 'การทำงานของ screensaver', type: 'select', options: [['', 'ค่าเริ่มต้น'], ['0', 'ปิดระหว่างใช้งาน'], ['1', 'ทำงานเมื่อแสดงวิดีโอ'], ['2', 'ทำงานตลอด']] },
      { flag: '-reset', label: 'รีเซ็ตเมื่อไม่มีข้อมูล (วินาที)', type: 'number', placeholder: '15', hint: 'ใส่ 0 เพื่อไม่รีเซ็ต' },
      { flag: '-nofreeze', label: 'ไม่ค้างภาพเดิมหลังการเชื่อมต่อหยุด', type: 'check' },
      { flag: '-nc', label: 'คงหน้าต่างภาพไว้หลังหยุดมิเรอร์', type: 'check' },
      { flag: '-nohold', label: 'ตัดเครื่องเดิมเมื่อมีเครื่องใหม่เชื่อมต่อ', type: 'check' },
      { flag: '-ble', label: 'เขียนข้อมูล Bluetooth LE beacon ลงไฟล์', type: 'optional', hint: 'ใส่ off เพื่อปิด beacon; รองรับตามระบบ' },
      { flag: '-key', label: 'ตำแหน่งไฟล์ private key', type: 'optional', hint: 'เว้นว่างเพื่อใช้ไฟล์เริ่มต้น' },
    ],
  },
  {
    id: 'diagnostics',
    title: 'บันทึกและเครื่องมือวิเคราะห์',
    fields: [
      { flag: '-FPSdata', label: 'แสดงรายงานเฟรมเรตจากเครื่องต้นทาง', type: 'check' },
      { flag: '-d', label: 'เปิด debug log', type: 'debug-select', options: [['', 'ปิด'], ['debug', 'เปิด'], ['1', 'เปิดโดยข้าม packet log']] },
      { flag: '-mp4', label: 'บันทึกสตรีมเป็น MP4', type: 'optional', hint: 'ใส่ชื่อไฟล์หรือเว้นว่างเพื่อใช้ recording' },
      { flag: '-vrtp', label: 'ส่งภาพออกทาง GStreamer pipeline', type: 'textarea', hint: 'ค่าขั้นสูง; pipeline ต่อจาก rtph264pay หรือ rtph265pay' },
      { flag: '-vdmp', label: 'บันทึกข้อมูลภาพ H.264', type: 'dump', hint: 'ไฟล์พื้นฐาน videodump.h264' },
      { flag: '-admp', label: 'บันทึกข้อมูลเสียงดิบ', type: 'dump', hint: 'ไฟล์พื้นฐาน audiodump.x.fmt' },
      { flag: '-dacp', label: 'ส่งออกข้อมูลรีโมต DACP', type: 'optional', hint: 'ใช้กับแอปควบคุมระยะไกล' },
      { flag: '-rc', label: 'อ่านค่าจากไฟล์ตั้งค่า UxPlay', type: 'text', placeholder: '/path/to/uxplayrc', hint: 'ค่าจากไฟล์นี้จะถูกนำมาก่อนค่าจากหน้าเว็บ' },
    ],
  },
];

export const fieldKey = (field: OptionDefinition) => field.id ?? field.flag;
