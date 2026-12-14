INSERT INTO categories(id,name,code) VALUES ('singing','Hát tiếng Anh','SINGING'),('dance','Nhảy trên nền nhạc tiếng Anh','DANCE');
INSERT INTO rounds(id,name,code) VALUES ('preliminary','Sơ loại','PRELIMINARY'),('final','Chung kết','FINAL');
-- Hát tiếng Anh – Sơ loại
INSERT INTO criteria(id,category_id,round_id,name,max_score,sort_order) VALUES
('s-p-1','singing','preliminary','Phát âm tiếng Anh',30,1),
('s-p-2','singing','preliminary','Thể hiện khả năng âm nhạc (nhịp, cao độ)',25,2),
('s-p-3','singing','preliminary','Xử lý bài hát (sắc thái, tình cảm)',15,3),
('s-p-4','singing','preliminary','Phong cách biểu diễn sân khấu',20,4),
('s-p-5','singing','preliminary','Sáng tạo (trang phục, phụ họa)',10,5);
-- Hát tiếng Anh – Chung kết
INSERT INTO criteria(id,category_id,round_id,name,max_score,sort_order) VALUES
('s-f-1','singing','final','Phát âm tiếng Anh',30,1),
('s-f-2','singing','final','Thể hiện khả năng âm nhạc (nhịp, cao độ)',25,2),
('s-f-3','singing','final','Xử lý bài hát (sắc thái, tình cảm)',15,3),
('s-f-4','singing','final','Phong cách biểu diễn sân khấu',15,4),
('s-f-5','singing','final','Sáng tạo (trang phục, phụ họa)',15,5);
-- Nhảy – Sơ loại và Chung kết
INSERT INTO criteria(id,category_id,round_id,name,max_score,sort_order) VALUES
('d-p-1','dance','preliminary','Kỹ thuật vũ đạo',30,1),
('d-p-2','dance','preliminary','Cảm nhạc, khớp nhạc',20,2),
('d-p-3','dance','preliminary','Sáng tạo trong biên đạo, cách thể hiện',20,3),
('d-p-4','dance','preliminary','Sự đồng đều, phối hợp đội hình; với cá nhân: độ hoàn thiện động tác',15,4),
('d-p-5','dance','preliminary','Biểu cảm, phong cách trình diễn, trang phục phù hợp lứa tuổi',15,5),
('d-f-1','dance','final','Kỹ thuật vũ đạo',30,1),
('d-f-2','dance','final','Cảm nhạc, khớp nhạc',20,2),
('d-f-3','dance','final','Sáng tạo trong biên đạo, cách thể hiện',20,3),
('d-f-4','dance','final','Sự đồng đều, phối hợp đội hình; với cá nhân: độ hoàn thiện động tác',15,4),
('d-f-5','dance','final','Biểu cảm, phong cách trình diễn, trang phục phù hợp lứa tuổi',15,5);
