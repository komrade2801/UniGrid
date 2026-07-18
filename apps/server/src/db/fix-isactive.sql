-- Скрипт для исправления isActive в organization_members
-- Устанавливает isActive = true для всех записей, где isActive IS NULL или isActive = false
-- Это нужно для обратной совместимости со старыми данными

UPDATE organization_members 
SET is_active = true 
WHERE is_active IS NULL OR is_active = false;

-- Проверка результата
SELECT 
  COUNT(*) as total_members,
  COUNT(*) FILTER (WHERE is_active = true) as active_members,
  COUNT(*) FILTER (WHERE is_active = false) as inactive_members,
  COUNT(*) FILTER (WHERE is_active IS NULL) as null_members
FROM organization_members;
