export const listHtml = (semester = "115-2", ids = ["100001"]) => `
<span id="label_title2">${semester.split("-")[0]} 學年度 第 ${semester.split("-")[1]} 學期 課程大綱</span>
<table><tr>${["開課學院", "開課系所", "課程名稱", "授課教師", "學分數", "課程大綱", "能力指標", "SDGs"].map(text => `<td>${text}</td>`).join("")}</tr>
${ids.map(id => `<tr><td>理工學院</td><td>資訊工程學系</td><td><a href="tea_preview_detail.aspx?syear=${semester.split("-")[0]}&term=${semester.split("-")[1]}&cour_no=${id}&course_dep_code=3500">測試課程${id}</a><br>[${id}]</td><td>測試教師</td><td>3</td><td>整理中</td><td>未完成</td><td>未完成</td></tr>`).join("")}</table>`;

export const detailHtml = (id = "100001", semester = "115-2") => `<table>${[
  ["Label1", "開課年度學期Year / Term", `${semester.split("-")[0]} 學年度 第 ${semester.split("-")[1]} 學期`],
  ["Label2", "課程電腦代號", id], ["Label3", "課程名稱(中文)", `測試課程${id}`],
  ["Label4", "授課老師", "測試教師"], ["Label14", "學分數/時數", "3"],
  ["Label5", "開課班級", "資訊工程學系&nbsp;資工一<br>Computer Science"],
  ["Label16", "必(選)修", "必修 Required"], ["Label10", "上課時間", "星期一，節次1、2、3<br>Mon, Period 1、2、3"],
  ["Label11", "上課教室", "A101"],
].map(([id, label, value]) => `<tr><td>${label}</td><td><span id="${id}">${value}</span></td></tr>`).join("")}</table>`;

export const snapshotFixture = (ids = ["100001"], semester = "115-2") => ({
  version: 1 as const, semester, fetchedAt: "2026-12-21T00:00:00.000Z", listHtml: listHtml(semester, ids),
  details: ids.map(id => ({ url: `https://ecourse.nutn.edu.tw/public/tea_preview_detail.aspx?syear=${semester.split("-")[0]}&term=${semester.split("-")[1]}&cour_no=${id}&course_dep_code=3500`, html: detailHtml(id, semester) })),
});

export const ewantItem = (name: string, semester = "115-2") => ({
  Result: "00", Message: "", sYear: semester.split("-")[0], Sec: semester.split("-")[1], SelCourNo: "106123", CourNo: "GE5463",
  CourName: name, TeaNo1: "", TeaName1: "", TeaName: "無", TeaEmail: "", AlPt: "", Credit: "2",
});

export const ewantSnapshotFixture = (items: ReturnType<typeof ewantItem>[], semester = "115-2") => ({
  version: 1 as const, source: "ewant" as const, semester, fetchedAt: "2026-12-21T00:00:00.000Z", items,
});
