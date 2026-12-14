export enum SectionType {
  INTAKE = 'intake',
  CHECKIN = 'checkin',
  OBD_SCAN = 'obd_scan',
  DIAGNOSIS = 'diagnosis',
  REPAIR = 'repair',
  PREVENTIVE = 'preventive',
  FINAL = 'final',
  /** Checklist de saída (fotos das áreas internas). SÓ a equipe vê: nunca publica, nunca vai pro cliente nem pro laudo. */
  EXIT_CHECK = 'exit_check',
}
