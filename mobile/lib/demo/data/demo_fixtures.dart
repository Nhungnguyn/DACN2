import '../models/study_models.dart';

// Toàn bộ nội dung dưới đây do ứng dụng cung cấp để minh họa UI.
// Không phải tài liệu người dùng tải lên hoặc kết quả API AI.
const demoSubjects = [
  StudySubject(
    id: 'database',
    name: 'Cơ sở dữ liệu',
    description: 'Từ mô hình quan hệ đến câu truy vấn đầu tiên.',
    symbol: '01',
  ),
  StudySubject(
    id: 'oop',
    name: 'Lập trình hướng đối tượng',
    description: 'Tổ chức chương trình với lớp và đối tượng.',
    symbol: '02',
  ),
  StudySubject(
    id: 'network',
    name: 'Mạng máy tính',
    description: 'Khám phá cách các thiết bị trao đổi dữ liệu.',
    symbol: '03',
  ),
];

const demoDocuments = [
  StudyDocument(
    id: 'relational',
    subjectId: 'database',
    title: 'Nhập môn mô hình quan hệ',
    pages: [
      'MÔ HÌNH QUAN HỆ\n\nDữ liệu được biểu diễn bằng các bảng. Mỗi hàng là một bản ghi, mỗi cột mô tả một thuộc tính. Ví dụ bảng SinhVien có các thuộc tính maSV, hoTen và lop.\n\nKhóa chính dùng để nhận diện duy nhất một bản ghi. Khóa chính không được nhận giá trị NULL và phải duy nhất.',
      'LIÊN KẾT GIỮA CÁC BẢNG\n\nKhóa ngoại tạo tham chiếu từ một bảng đến khóa được tham chiếu của bảng khác. Ví dụ maLop trong bảng SinhVien có thể tham chiếu maLop của bảng Lop.\n\nRàng buộc toàn vẹn tham chiếu giúp tránh các liên kết không hợp lệ.',
    ],
    summary: [
      'Dữ liệu quan hệ được tổ chức thành bảng, hàng và cột.',
      'Khóa chính xác định duy nhất bản ghi, không NULL. (Trang 1)',
      'Khóa ngoại biểu diễn tham chiếu giữa các bảng. (Trang 2)',
    ],
    suggestedQuestion: 'Khóa chính dùng để làm gì?',
    sampleAnswer: 'Nội dung minh họa: khóa chính nhận diện duy nhất một bản ghi; giá trị phải duy nhất và không NULL. Nguồn: trang mẫu 1.',
    questions: [
      QuizQuestion(
        prompt: 'Khóa chính có đặc điểm nào?',
        options: [
          'Duy nhất và không NULL',
          'Luôn chứa văn bản',
          'Có thể trùng giữa mọi hàng',
        ],
        correctIndex: 0,
        explanation:
            'Trang mẫu 1: khóa chính nhận diện duy nhất bản ghi và không NULL.',
      ),
      QuizQuestion(
        prompt: 'Khóa ngoại dùng để làm gì?',
        options: [
          'Đổi tên bảng',
          'Tạo tham chiếu giữa bảng',
          'Xóa mọi bản ghi',
        ],
        correctIndex: 1,
        explanation: 'Trang mẫu 2: khóa ngoại tạo tham chiếu đến bảng khác.',
      ),
    ],
  ),
  StudyDocument(
    id: 'objects',
    subjectId: 'oop',
    title: 'Lớp, đối tượng và tính đóng gói',
    pages: [
      'LỚP VÀ ĐỐI TƯỢNG\n\nLớp mô tả thuộc tính và hành vi chung. Đối tượng là một thể hiện cụ thể của lớp. Ví dụ lớp SinhVien có thuộc tính hoTen và phương thức hoc(); mỗi sinh viên cụ thể có trạng thái riêng.',
      'ĐÓNG GÓI\n\nĐóng gói kết hợp dữ liệu và hành vi trong một đơn vị, đồng thời kiểm soát cách truy cập trạng thái bên trong. Phương thức công khai có thể kiểm tra dữ liệu đầu vào trước khi cập nhật thuộc tính riêng tư.',
    ],
    summary: [
      'Lớp mô tả cấu trúc và hành vi chung. (Trang 1)',
      'Đối tượng là một thể hiện cụ thể của lớp. (Trang 1)',
      'Đóng gói kiểm soát truy cập trạng thái bên trong. (Trang 2)',
    ],
    suggestedQuestion: 'Đối tượng là gì?',
    sampleAnswer: 'Nội dung minh họa: đối tượng là một thể hiện cụ thể của lớp, có trạng thái riêng. Nguồn: trang mẫu 1.',
    questions: [
      QuizQuestion(
        prompt: 'Đối tượng là gì?',
        options: [
          'Một cơ sở dữ liệu',
          'Một thể hiện của lớp',
          'Một giao thức mạng',
        ],
        correctIndex: 1,
        explanation:
            'Trang mẫu 1 định nghĩa đối tượng là thể hiện cụ thể của lớp.',
      ),
      QuizQuestion(
        prompt: 'Đóng gói giúp điều gì?',
        options: [
          'Bỏ mọi kiểm tra',
          'Chia sẻ mọi thuộc tính công khai',
          'Kiểm soát truy cập trạng thái',
        ],
        correctIndex: 2,
        explanation:
            'Trang mẫu 2 mô tả việc kiểm soát truy cập dữ liệu nội bộ.',
      ),
    ],
  ),
  StudyDocument(
    id: 'tcp',
    subjectId: 'network',
    title: 'TCP và UDP: các khái niệm cơ bản',
    pages: [
      'GIAO THỨC TCP\n\nTCP cung cấp luồng byte có thứ tự và cơ chế truyền lại khi mất dữ liệu. Kết nối được thiết lập trước khi trao đổi dữ liệu ứng dụng. TCP dùng xác nhận và điều khiển luồng để hỗ trợ truyền dữ liệu tin cậy.',
      'GIAO THỨC UDP\n\nUDP gửi các datagram và không cung cấp cơ chế đảm bảo giao nhận hoặc thứ tự như TCP. Ứng dụng có thể tự xử lý mất gói. UDP có thể phù hợp cho các trường hợp cần độ trễ thấp và chấp nhận mất một phần dữ liệu.',
    ],
    summary: [
      'TCP cung cấp luồng byte có thứ tự và cơ chế truyền lại. (Trang 1)',
      'UDP gửi datagram, không đảm bảo giao nhận hay thứ tự. (Trang 2)',
      'Lựa chọn giao thức phụ thuộc yêu cầu của ứng dụng.',
    ],
    suggestedQuestion: 'TCP hỗ trợ truyền dữ liệu tin cậy như thế nào?',
    sampleAnswer: 'Nội dung minh họa: TCP dùng xác nhận, truyền lại và đảm bảo thứ tự dữ liệu. Nguồn: trang mẫu 1.',
    questions: [
      QuizQuestion(
        prompt: 'Giao thức nào cung cấp luồng byte có thứ tự?',
        options: ['UDP', 'Cả hai luôn giống nhau', 'TCP'],
        correctIndex: 2,
        explanation: 'Trang mẫu 1: TCP cung cấp luồng byte có thứ tự.',
      ),
      QuizQuestion(
        prompt: 'UDP có đảm bảo giao nhận mọi datagram không?',
        options: ['Không', 'Có, luôn luôn', 'Chỉ khi không có TCP'],
        correctIndex: 0,
        explanation: 'Trang mẫu 2: UDP không cung cấp đảm bảo giao nhận.',
      ),
    ],
  ),
];
