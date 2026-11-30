export type Subject = {
  id: string;
  name: string;
  description: string;
  documentCount: number;
  color: string;
};

export type DocumentItem = {
  id: string;
  title: string;
  subject: string;
  pages: number;
  updatedAt: string;
};

export const subjects: Subject[] = [
  {
    id: "database",
    name: "Cơ sở dữ liệu",
    description: "Mô hình quan hệ, SQL và thiết kế dữ liệu.",
    documentCount: 4,
    color: "#256B59",
  },
  {
    id: "oop",
    name: "Lập trình hướng đối tượng",
    description: "Lớp, đối tượng, kế thừa và đóng gói.",
    documentCount: 3,
    color: "#6B7FD7",
  },
  {
    id: "network",
    name: "Mạng máy tính",
    description: "Giao thức, mô hình OSI và truyền dữ liệu.",
    documentCount: 5,
    color: "#C26D3A",
  },
];

export const documents: DocumentItem[] = [
  {
    id: "relational",
    title: "Nhập môn mô hình quan hệ",
    subject: "Cơ sở dữ liệu",
    pages: 24,
    updatedAt: "Hôm nay",
  },
  {
    id: "sql",
    title: "Câu truy vấn SQL cơ bản",
    subject: "Cơ sở dữ liệu",
    pages: 18,
    updatedAt: "Hôm qua",
  },
  {
    id: "oop-class",
    title: "Lớp, đối tượng và tính đóng gói",
    subject: "Lập trình hướng đối tượng",
    pages: 32,
    updatedAt: "3 ngày trước",
  },
  {
    id: "tcp",
    title: "TCP và UDP: các khái niệm cơ bản",
    subject: "Mạng máy tính",
    pages: 20,
    updatedAt: "1 tuần trước",
  },
];
